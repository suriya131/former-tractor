import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createAccount,
  deleteAccount,
  fetchAccounts,
  fetchSiteTitle,
  loginUserAccount,
  saveSiteTitle,
  updateAccount,
  updateAccountPayment,
} from './api/accounts';
import { computeSummaryFromRecords, filterRecords } from './api/storeUtils';
import { isSupabaseConfigured } from './api/supabaseStore';
import Header from './components/Header';
import SplashScreen from './components/SplashScreen';
import DashboardCards from './components/DashboardCards';
import AccountForm from './components/AccountForm';
import FilterToolbar from './components/FilterToolbar';
import AccountTable from './components/AccountTable';
import CustomerSummaryPanel from './components/CustomerSummaryPanel';
import BillModal from './components/BillModal';
import BillSheet from './components/BillSheet';
import DeleteConfirmModal from './components/DeleteConfirmModal';
import EditAccountModal from './components/EditAccountModal';
import LoginModal from './components/LoginModal';
import PaymentModal from './components/PaymentModal';
import PersonBreakdownModal from './components/PersonBreakdownModal';
import PrintableLedger from './components/PrintableLedger';
import TitleModal from './components/TitleModal';
import Toast from './components/Toast';
import {
  exportAllBillsToPdf,
  exportElementToPdf,
  exportToExcel,
} from './utils/exportUtils';
import {
  formatCurrency,
  formatTamilDate,
  formatTamilMonth,
  getCurrentMonthIso,
  getTodayIso,
} from './utils/format';
import { applyGreenTheme, getSavedThemeId } from './utils/themePresets';

const EMPTY_SUMMARY = {
  today_income: 0,
  today_acres: 0,
  today_records: 0,
  total_income: 0,
  total_acres: 0,
  total_mudai: 0,
  collected_amount: 0,
  pending_amount: 0,
  pending_records: 0,
  total_customers: 0,
  total_records: 0,
  customer_summaries: [],
  storage_mode: 'sqlite',
};

export default function App() {
  const [allRecords, setAllRecords] = useState([]);
  const [storageMode, setStorageMode] = useState(() =>
    isSupabaseConfigured() ? 'supabase' : 'offline'
  );
  const [recordsReady, setRecordsReady] = useState(false);
  const [titleReady, setTitleReady] = useState(false);
  const [minSplashDone, setMinSplashDone] = useState(false);
  const [splashVisible, setSplashVisible] = useState(true);
  const [splashFading, setSplashFading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [payingId, setPayingId] = useState(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingAllBills, setExportingAllBills] = useState(false);

  const [activeView, setActiveView] = useState('ledger');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [period, setPeriod] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [selectedDate, setSelectedDate] = useState(getTodayIso());
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthIso());

  const [billRecord, setBillRecord] = useState(null);
  const [editRecord, setEditRecord] = useState(null);
  const [paymentRecord, setPaymentRecord] = useState(null);
  const [breakdownMode, setBreakdownMode] = useState(null);
  const [showTitleModal, setShowTitleModal] = useState(false);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [activeTheme, setActiveTheme] = useState(() => applyGreenTheme(getSavedThemeId()));
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const saved = window.localStorage.getItem('tractor_current_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [savingTitle, setSavingTitle] = useState(false);
  const [customTitle, setCustomTitle] = useState(() => {
    try {
      return window.localStorage.getItem('tractor_custom_title') || '';
    } catch {
      return '';
    }
  });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [toast, setToast] = useState(null);

  const nameInputRef = useRef(null);
  const pdfCaptureRef = useRef(null);
  const allBillsCaptureRef = useRef(null);
  const toastTimerRef = useRef(null);

  const notify = useCallback((message, type = 'success') => {
    setToast({ message, type });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3400);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
    }, 180);
    return () => clearTimeout(timer);
  }, [search]);

  const loadAllRecords = useCallback(
    async (signal) => {
      if (!currentUser) {
        setAllRecords([]);
        return;
      }
      setLoading(true);
      const allRes = await fetchAccounts({ period: 'all' }, signal);
      if (!signal?.aborted) {
        setAllRecords(allRes?.records || []);
        setStorageMode(isSupabaseConfigured() ? 'supabase' : 'offline');
      }
    },
    [currentUser]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadAllRecords(controller.signal)
      .catch((err) => {
        if (err.name !== 'AbortError') {
          notify(err.message || 'கணக்குப் பட்டியலை ஏற்றுவதில் பிழை ஏற்பட்டது.', 'error');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
          setRecordsReady(true);
        }
      });
    return () => controller.abort();
  }, [loadAllRecords, notify]);

  useEffect(() => {
    const controller = new AbortController();
    fetchSiteTitle(controller.signal)
      .then((res) => {
        if (typeof res.title === 'string') {
          setCustomTitle(res.title);
          try {
            window.localStorage.setItem('tractor_custom_title', res.title);
          } catch {
            // ignore storage errors
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) {
          setTitleReady(true);
        }
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    document.title = customTitle ? `🚜 ${customTitle}` : '🚜 விவசாயி டிராக்டர் கணக்கு';
  }, [customTitle]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setMinSplashDone(true);
    }, 5000);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!splashVisible) return undefined;
    if (minSplashDone) {
      setSplashFading(true);
      const timer = setTimeout(() => setSplashVisible(false), 350);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [splashVisible, minSplashDone]);

  const numberedAllRecords = useMemo(() => {
    if (!allRecords || allRecords.length === 0) return [];
    const sortedAsc = [...allRecords].sort((a, b) => Number(a.id) - Number(b.id));
    const map = new Map();
    sortedAsc.forEach((item, idx) => {
      map.set(item.id, idx + 1);
    });
    return allRecords.map((item) => ({
      ...item,
      bill_no: map.get(item.id) || item.id,
    }));
  }, [allRecords]);

  const summary = useMemo(() => {
    if (!currentUser) return EMPTY_SUMMARY;
    return computeSummaryFromRecords(numberedAllRecords, storageMode);
  }, [currentUser, numberedAllRecords, storageMode]);

  const records = useMemo(() => {
    if (!currentUser) return [];
    return filterRecords(numberedAllRecords, {
      search: debouncedSearch,
      period,
      date: period === 'date' ? selectedDate : '',
      month: period === 'monthly' ? selectedMonth : '',
      payment: paymentFilter,
    });
  }, [currentUser, numberedAllRecords, debouncedSearch, period, selectedDate, selectedMonth, paymentFilter]);

  function getPeriodLabel() {
    let base = 'அனைத்துக் கணக்குகள்';
    if (period === 'daily') base = `தினசரி கணக்கு (${formatTamilDate(getTodayIso())})`;
    else if (period === 'monthly') base = `மாதவரி கணக்கு (${formatTamilMonth(selectedMonth)})`;
    else if (period === 'date') base = `தேதி வாரியான கணக்கு (${formatTamilDate(selectedDate)})`;

    if (paymentFilter === 'pending') return `${base} • நிலுவை மட்டும்`;
    if (paymentFilter === 'paid') return `${base} • பெற்றது மட்டும்`;
    return base;
  }

  const upsertRecordInState = useCallback((record) => {
    if (!record) return;
    setAllRecords((prev) => {
      const idx = prev.findIndex((item) => item.id === record.id);
      if (idx === -1) return [record, ...prev];
      const next = prev.slice();
      next[idx] = record;
      return next;
    });
  }, []);

  async function handleCreate(payload) {
    if (!currentUser) {
      setShowLoginModal(true);
      notify('கணக்கு சேர்க்க முதலில் உள்நுழையவும்.', 'error');
      return false;
    }
    try {
      setSaving(true);
      const res = await createAccount(payload);
      if (res.record) {
        upsertRecordInState(res.record);
      } else {
        await loadAllRecords();
      }
      notify(
        res.merged
          ? `${res.record?.customer_name || 'வாடிக்கையாளர்'} கணக்கில் புதிய விவரம் சேர்க்கப்பட்டது.`
          : 'புதிய கணக்கு வெற்றிகரமாகச் சேமிக்கப்பட்டது.'
      );
      return true;
    } catch (err) {
      notify(err.message || 'கணக்கைச் சேமிப்பதில் பிழை ஏற்பட்டது.', 'error');
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdate(id, payload) {
    try {
      setSaving(true);
      const res = await updateAccount(id, payload);
      setEditRecord(null);
      if (res.record) {
        upsertRecordInState(res.record);
      } else {
        await loadAllRecords();
      }
      notify('கணக்கு விவரம் வெற்றிகரமாகப் புதுப்பிக்கப்பட்டது.');
    } catch (err) {
      notify(err.message || 'கணக்கைப் புதுப்பிப்பதில் பிழை ஏற்பட்டது.', 'error');
    } finally {
      setSaving(false);
    }
  }

  function handleMarkPaid(record) {
    setPaymentRecord(record);
  }

  async function handleConfirmPayment(record, receivedAmount) {
    try {
      setPayingId(record.id);
      const alreadyPaid = Number(record.paid_amount) || 0;
      const totalAmount = Number(record.total_amount) || 0;
      const nextPaid = Math.min(
        totalAmount,
        Math.round((alreadyPaid + receivedAmount + Number.EPSILON) * 100) / 100
      );
      const res = await updateAccountPayment(record.id, { paid_amount: nextPaid });
      setPaymentRecord(null);
      if (res.record) {
        upsertRecordInState(res.record);
      } else {
        await loadAllRecords();
      }

      const nextBalance = Math.max(0, Math.round((totalAmount - nextPaid + Number.EPSILON) * 100) / 100);
      if (nextBalance <= 0) {
        notify(`${record.customer_name} கணக்கு முழுவதும் பெற்றதாகக் குறிக்கப்பட்டது.`);
      } else {
        notify(
          `${record.customer_name} — ${formatCurrency(receivedAmount)} கழிக்கப்பட்டது (மீதி நிலுவை: ${formatCurrency(nextBalance)}).`
        );
      }
    } catch (err) {
      notify(err.message || 'கட்டணத்தைப் புதுப்பிப்பதில் பிழை ஏற்பட்டது.', 'error');
    } finally {
      setPayingId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    try {
      setDeleting(true);
      const targetId = deleteTarget.id;
      await deleteAccount(targetId);
      setDeleteTarget(null);
      setAllRecords((prev) => prev.filter((item) => item.id !== targetId));
      notify('கணக்கு பாதுகாப்பாக நீக்கப்பட்டது.');
    } catch (err) {
      notify(err.message || 'கணக்கை நீக்குவதில் பிழை ஏற்பட்டது.', 'error');
    } finally {
      setDeleting(false);
    }
  }

  async function handleSaveTitle(nextTitle) {
    try {
      setSavingTitle(true);
      const res = await saveSiteTitle(nextTitle);
      const finalTitle = typeof res.title === 'string' ? res.title : nextTitle;
      setCustomTitle(finalTitle);
      try {
        window.localStorage.setItem('tractor_custom_title', finalTitle);
      } catch {
        // ignore storage errors
      }
      setShowTitleModal(false);
      notify(
        finalTitle
          ? `தலைப்பு "${finalTitle}" எனச் சேமிக்கப்பட்டது.`
          : 'இயல்புநிலைத் தலைப்பு மீட்டமைக்கப்பட்டது.'
      );
    } catch (err) {
      notify(err.message || 'தலைப்பைச் சேமிப்பதில் பிழை ஏற்பட்டது.', 'error');
    } finally {
      setSavingTitle(false);
    }
  }

  function handleSelectCustomer(customerName, scrollTarget = 'ledger-section') {
    setSearch(customerName);
    setDebouncedSearch(customerName);
    setPeriod('all');
    setPaymentFilter('all');
    setActiveView('ledger');
    const el = document.getElementById(scrollTarget);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function handleClearPersonFilter() {
    setSearch('');
    setDebouncedSearch('');
  }

  const activeSearch = debouncedSearch.trim();
  const isPersonFiltered = Boolean(activeSearch);
  const dashboardSummary = useMemo(() => {
    if (!isPersonFiltered) return summary;
    const today = getTodayIso();
    let todayIncome = 0;
    let todayAcres = 0;
    let todayRecords = 0;
    let totalIncome = 0;
    let totalAcres = 0;
    let totalMudai = 0;
    let collectedAmount = 0;
    let pendingAmount = 0;
    let pendingRecords = 0;
    const customers = new Set();

    for (const r of records) {
      const total = Number(r.total_amount) || 0;
      const paid = Number(r.paid_amount) || 0;
      const balance = Number(r.balance_amount ?? Math.max(0, total - paid)) || 0;
      const acres = Number(r.acres) || 0;
      const items = Array.isArray(r.work_items) ? r.work_items : [];
      const rowMudai =
        items.length > 0
          ? items.reduce((s, it) => s + (Number(it.mudai) || 0), 0)
          : acres <= 0 && Number(r.phone) > 0
            ? Number(r.phone)
            : 0;

      totalIncome += total;
      totalAcres += acres;
      totalMudai += rowMudai;
      collectedAmount += paid;
      pendingAmount += balance;
      if (balance > 0) pendingRecords += 1;
      if (r.customer_name) customers.add(r.customer_name.trim().toLowerCase());
      if (r.work_date === today) {
        todayIncome += total;
        todayAcres += acres;
        todayRecords += 1;
      }
    }

    const round = (v) => Math.round((v + Number.EPSILON) * 100) / 100;
    const uniqueName =
      customers.size === 1 && records[0]?.customer_name
        ? records[0].customer_name.trim()
        : '';

    return {
      ...summary,
      today_income: round(todayIncome),
      today_acres: round(todayAcres),
      today_records: todayRecords,
      total_income: round(totalIncome),
      total_acres: round(totalAcres),
      total_mudai: round(totalMudai),
      collected_amount: round(collectedAmount),
      pending_amount: round(pendingAmount),
      pending_records: pendingRecords,
      total_customers: customers.size,
      total_records: records.length,
      filtered_label: uniqueName || activeSearch,
      filtered_phone: customers.size === 1 ? records.find((r) => r.phone)?.phone || '' : '',
    };
  }, [isPersonFiltered, activeSearch, records, summary]);

  function handleTogglePendingFilter() {
    setActiveView('ledger');
    setPaymentFilter('pending');
    const el = document.getElementById('ledger-section');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function handlePrintLedger() {
    document.body.classList.add('printing-ledger');
    const cleanup = () => {
      document.body.classList.remove('printing-ledger');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 1200);
  }

  async function handleDownloadPdf() {
    try {
      setExportingPdf(true);
      await exportElementToPdf(
        pdfCaptureRef.current,
        `விவசாயி-டிராக்டர்-கணக்கு-${getTodayIso()}.pdf`,
        'landscape'
      );
      notify('PDF அறிக்கை வெற்றிகரமாகப் பதிவிறக்கப்பட்டது.');
    } catch (err) {
      notify(err.message || 'PDF பதிவிறக்குவதில் பிழை ஏற்பட்டது.', 'error');
    } finally {
      setExportingPdf(false);
    }
  }

  async function handleDownloadAllBillsPdf() {
    try {
      setExportingAllBills(true);
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve))
      );
      await exportAllBillsToPdf(
        allBillsCaptureRef.current,
        `விவசாயி-அனைத்து-ரசீதுகள்-${getTodayIso()}.pdf`
      );
      notify(`அனைத்து ரசீதுகளும் (${records.length}) PDF ஆகப் பதிவிறக்கப்பட்டது.`);
    } catch (err) {
      notify(err.message || 'அனைத்து ரசீது PDF பதிவிறக்குவதில் பிழை ஏற்பட்டது.', 'error');
    } finally {
      setExportingAllBills(false);
    }
  }

  async function handleDownloadExcel() {
    try {
      await exportToExcel(records, getPeriodLabel());
      notify('Excel கோப்பு வெற்றிகரமாகப் பதிவிறக்கப்பட்டது.');
    } catch {
      notify('Excel பதிவிறக்குவதில் பிழை ஏற்பட்டது.', 'error');
    }
  }

  async function handleLoginUser(username, password) {
    try {
      const result = await loginUserAccount(username, password);
      if (!result || !result.ok) {
        return { ok: false, error: result?.error || 'உள்நுழைவு தோல்வியடைந்தது.' };
      }

      const userObj = result.user;
      window.localStorage.setItem('tractor_current_user', JSON.stringify(userObj));
      setCurrentUser(userObj);
      setShowLoginModal(false);

      const titleData = await fetchSiteTitle().catch(() => ({ title: '' }));
      setCustomTitle(titleData?.title || '');

      notify(`வணக்கம் ${userObj.username}! வெற்றிகரமாக உள்நுழைந்துள்ளீர்கள்.`);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message || 'உள்நுழைவில் பிழை ஏற்பட்டது.' };
    }
  }

  function handleLogoutUser() {
    try {
      window.localStorage.removeItem('tractor_current_user');
    } catch {
      // ignore
    }
    setCurrentUser(null);
    setAllRecords([]);
    fetchSiteTitle()
      .then((data) => setCustomTitle(data?.title || ''))
      .catch(() => {});
    notify('வெற்றிகரமாக வெளியேறிவிட்டீர்கள்.');
  }

  function handleCloudConfigSaved() {
    loadAllRecords()
      .catch(() => {})
      .finally(() => setLoading(false));
    fetchSiteTitle()
      .then((data) => setCustomTitle(data?.title || ''))
      .catch(() => {});
    notify('Cloud Sync அமைப்பு சேமிக்கப்பட்டது.');
  }

  function handleThemeChange(themeId) {
    const applied = applyGreenTheme(themeId);
    setActiveTheme(applied);
  }

  return (
    <>
      {splashVisible && <SplashScreen fadingOut={splashFading} />}
      <div id="main-app-section" className="main-page-wrap">
        <div className="app-shell">
        <Header
          onEditTitleClick={() => setShowTitleModal(true)}
          customTitle={customTitle}
          storageMode={summary.storage_mode}
          currentUser={currentUser}
          onLoginClick={() => setShowLoginModal(true)}
          activeTheme={activeTheme}
          onThemeChange={handleThemeChange}
        />

        <DashboardCards
          summary={dashboardSummary}
          activePaymentFilter={paymentFilter}
          onClearPersonFilter={handleClearPersonFilter}
          onOpenBreakdown={setBreakdownMode}
        />

        <AccountForm
          onSubmit={handleCreate}
          saving={saving}
          nameInputRef={nameInputRef}
          customerSuggestions={summary.customer_summaries || []}
        />

        <section id="ledger-section" className="panel">
          <div className="panel-header no-print">
            <div>
              <h2 className="panel-title">
                <span>📒</span>
                <span>டிராக்டர் வேலை கணக்குப் பட்டியல்</span>
              </h2>
              <p className="panel-subtitle">
                {activeView === 'customers'
                  ? `வாடிக்கையாளர் வாரியான சுருக்கம் (${(summary.customer_summaries || []).length} பேர்)`
                  : getPeriodLabel()}
              </p>
            </div>

            <div className="view-switch" role="tablist" aria-label="பார்வை தேர்வு">
              <button
                type="button"
                role="tab"
                aria-selected={activeView === 'ledger'}
                className={`view-switch-btn ${activeView === 'ledger' ? 'active' : ''}`}
                onClick={() => setActiveView('ledger')}
              >
                📋 கணக்குப் பட்டியல்
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeView === 'customers'}
                className={`view-switch-btn ${activeView === 'customers' ? 'active' : ''}`}
                onClick={() => setActiveView('customers')}
              >
                👥 வாடிக்கையாளர்கள் ({(summary.customer_summaries || []).length})
              </button>
            </div>
          </div>

          {activeView === 'ledger' ? (
            <>
              <FilterToolbar
                search={search}
                onSearchChange={setSearch}
                period={period}
                onPeriodChange={setPeriod}
                paymentFilter={paymentFilter}
                onPaymentFilterChange={setPaymentFilter}
                selectedDate={selectedDate}
                onDateChange={setSelectedDate}
                selectedMonth={selectedMonth}
                onMonthChange={setSelectedMonth}
                onPrintLedger={handlePrintLedger}
                onDownloadPdf={handleDownloadPdf}
                onDownloadAllBillsPdf={handleDownloadAllBillsPdf}
                onDownloadExcel={handleDownloadExcel}
                exportingPdf={exportingPdf}
                exportingAllBills={exportingAllBills}
                recordCount={records.length}
              />

              <AccountTable
                records={records}
                loading={loading}
                payingId={payingId}
                onMarkPaid={handleMarkPaid}
                onViewBill={setBillRecord}
                onEdit={setEditRecord}
                onDelete={setDeleteTarget}
                onSelectCustomer={(name) => handleSelectCustomer(name, 'dashboard-section')}
              />
            </>
          ) : (
            <CustomerSummaryPanel
              customers={summary.customer_summaries || []}
              onSelectCustomer={handleSelectCustomer}
            />
          )}
        </section>

        <footer className="app-footer no-print">
          <span>🚜 விவசாயி டிராக்டர் கணக்கு — எளிய உழவு மற்றும் வாடிக்கையாளர் கணக்கு மேலாண்மை</span>
          <span>
            மொத்தப் பதிவுகள்: {summary.total_records} • பெற்றது:{' '}
            {summary.collected_amount ? `₹${summary.collected_amount.toLocaleString('en-IN')}` : '₹0'}
          </span>
        </footer>
        </div>
      </div>

      <PrintableLedger
        records={records}
        periodLabel={getPeriodLabel()}
        customTitle={customTitle}
        captureRef={pdfCaptureRef}
      />

      {exportingAllBills && (
        <div ref={allBillsCaptureRef} className="pdf-capture-container" aria-hidden="true">
          <div style={{ width: '720px', background: '#ffffff', padding: '12px' }}>
            {records.map((item) => (
              <div key={item.id} style={{ marginBottom: '20px' }}>
                <BillSheet record={item} customTitle={customTitle} />
              </div>
            ))}
          </div>
        </div>
      )}

      <BillModal
        record={billRecord}
        customTitle={customTitle}
        totalBillCount={records.length}
        exportingAllBills={exportingAllBills}
        onDownloadAllBillsPdf={handleDownloadAllBillsPdf}
        onClose={() => setBillRecord(null)}
        onNotify={notify}
      />

      <EditAccountModal
        record={editRecord}
        saving={saving}
        onSave={handleUpdate}
        onCancel={() => setEditRecord(null)}
      />

      <PaymentModal
        record={paymentRecord}
        saving={payingId === paymentRecord?.id}
        onConfirm={handleConfirmPayment}
        onCancel={() => setPaymentRecord(null)}
      />

      <PersonBreakdownModal
        mode={breakdownMode}
        customers={summary.customer_summaries || []}
        onSelectCustomer={(name) => handleSelectCustomer(name, 'dashboard-section')}
        onFilterPending={handleTogglePendingFilter}
        onClose={() => setBreakdownMode(null)}
      />

      <DeleteConfirmModal
        record={deleteTarget}
        deleting={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <TitleModal
        open={showTitleModal}
        currentTitle={customTitle}
        saving={savingTitle}
        onSave={handleSaveTitle}
        onCancel={() => setShowTitleModal(false)}
      />

      <LoginModal
        isOpen={showLoginModal}
        currentUser={currentUser}
        onLogin={handleLoginUser}
        onLogout={handleLogoutUser}
        onCloudConfigSaved={handleCloudConfigSaved}
        onClose={() => setShowLoginModal(false)}
      />

      <Toast toast={toast} />
    </>
  );
}
