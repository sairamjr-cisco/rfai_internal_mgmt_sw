import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Wifi,
  WifiOff,
  RefreshCw,
  LayoutDashboard,
  Tablet,
  PackageCheck,
  History,
  AlertTriangle,
  CheckCircle2,
  Activity,
  Factory,
  Thermometer,
  Droplets,
  Scale,
  FileCheck2,
  Search,
  Plus,
  ArrowRight,
  X,
  ShieldAlert,
  ShieldCheck,
  ClipboardCheck,
  Layers,
  IndianRupee,
  LogOut,
  Lock,
  Play,
  Pause,
  RotateCcw,
  KeyRound,
  Users,
  Wrench,
  AlertOctagon,
  Calculator,
  Download,
  CalendarClock,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { API_BASE_URL, apiRequest, setUnauthorizedHandler } from './api/client';
import { enqueueMutation, flushOutbox, getOutbox } from './utils/offlineQueue';

const formatINR = (num) => {
  const n = Number(num) || 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(n);
};

const statusBadgeClass = (status) => {
  switch (status) {
    case 'RELEASED':
    case 'RUNNING':
    case 'COMPLETED':
    case 'APPROVED':
      return 'bg-emerald-100 text-emerald-800 border-emerald-300';
    case 'QC_HOLD':
    case 'IDLE':
    case 'IN_PROGRESS':
    case 'PENDING_QC':
    case 'REWORK':
    case 'PAUSED':
    case 'PLANNED':
      return 'bg-amber-100 text-amber-800 border-amber-300';
    case 'REJECTED':
    case 'BREAKDOWN':
      return 'bg-rose-100 text-rose-800 border-rose-300';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-300';
  }
};

export default function App() {
  // Session & Auth
  const [token, setToken] = useState(() => localStorage.getItem('rfai_token'));
  const [user, setUser] = useState(() => {
    try {
      const raw = localStorage.getItem('rfai_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [loginEmail, setLoginEmail] = useState(
    import.meta.env.DEV ? 'admin@rfai.local' : ''
  );
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState(null);
  const [loginLoading, setLoginLoading] = useState(false);

  // Navigation & Connectivity
  const [activeTab, setActiveTab] = useState('control_tower');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [outbox, setOutbox] = useState(() => getOutbox());
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState(null);
  const [backendBanner, setBackendBanner] = useState(null);

  // Shared API Data
  const [controlTower, setControlTower] = useState(null);
  const [workOrders, setWorkOrders] = useState([]);
  const [items, setItems] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [stores, setStores] = useState([]);
  const [machines, setMachines] = useState([]);
  const [boms, setBoms] = useState([]);
  const [sops, setSops] = useState([]);
  const [specs, setSpecs] = useState([]);
  const [lots, setLots] = useState([]);
  const [fefoLots, setFefoLots] = useState([]);
  const [pendingInspections, setPendingInspections] = useState({
    hold_lots: [],
    pending_inspections: [],
  });
  const [auditLogs, setAuditLogs] = useState([]);

  // Phase 2 Shared Data
  const [equipmentList, setEquipmentList] = useState([]);
  const [maintenanceLogs, setMaintenanceLogs] = useState([]);
  const [calibrations, setCalibrations] = useState([]);
  const [maintenanceDue, setMaintenanceDue] = useState({
    cutoff_date: '',
    due_pm_equipment: [],
    due_calibrations: [],
  });
  const [deviations, setDeviations] = useState([]);
  const [capaActions, setCapaActions] = useState([]);

  // Tab 1 Drawer
  const [batchRecord, setBatchRecord] = useState(null);
  const [batchRecordLoading, setBatchRecordLoading] = useState(false);

  // Tab 2 Operator State
  const [selectedWoId, setSelectedWoId] = useState('');
  const [lotSearch, setLotSearch] = useState('');
  const [selectedLotId, setSelectedLotId] = useState('');
  const [consumeQty, setConsumeQty] = useState('50');
  const [paramName, setParamName] = useState('Chamber Temp (°C)');
  const [paramValue, setParamValue] = useState('48.5');
  const paramUom = '°C';
  const [lastParamResult, setLastParamResult] = useState(null);
  const [goodOutputQty, setGoodOutputQty] = useState('100');
  const [moistureLossKg, setMoistureLossKg] = useState('250');
  const [processLossKg, setProcessLossKg] = useState('10');
  const [wasteKg, setWasteKg] = useState('5');
  const [byproductKg, setByproductKg] = useState('15');
  const [lastMassBalance, setLastMassBalance] = useState(null);
  const [operatorAlert, setOperatorAlert] = useState(null);

  // Tab 2 New Work Order Modal
  const [showWoModal, setShowWoModal] = useState(false);
  const [woItemId, setWoItemId] = useState('');
  const [woMachineId, setWoMachineId] = useState('');
  const [woBomId, setWoBomId] = useState('');
  const [woSopId, setWoSopId] = useState('');
  const [woSpecId, setWoSpecId] = useState('');
  const [woPlannedQty, setWoPlannedQty] = useState('100');
  const [woSalesOrderRef, setWoSalesOrderRef] = useState('');
  const [woError, setWoError] = useState(null);
  const [woSaving, setWoSaving] = useState(false);

  // Change Password & User Management Modals
  const [showPwdModal, setShowPwdModal] = useState(false);
  const [curPwd, setCurPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [pwdError, setPwdError] = useState(null);
  const [pwdSaving, setPwdSaving] = useState(false);

  const [showUsersModal, setShowUsersModal] = useState(false);
  const [usersList, setUsersList] = useState([]);
  const [rolesList, setRolesList] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersError, setUsersError] = useState(null);
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserName, setNewUserName] = useState('');
  const [newUserPwd, setNewUserPwd] = useState('');
  const [newUserRole, setNewUserRole] = useState('Production');
  const [creatingUser, setCreatingUser] = useState(false);

  // Tab 5: Maintenance & Calibration Modals
  const [showEquipModal, setShowEquipModal] = useState(false);
  const [eqCode, setEqCode] = useState('');
  const [eqName, setEqName] = useState('');
  const [eqLine, setEqLine] = useState('');
  const [eqType, setEqType] = useState('Dryer');
  const [eqStatus, setEqStatus] = useState('OPERATIONAL');
  const [eqNextPm, setEqNextPm] = useState('');
  const [eqError, setEqError] = useState(null);
  const [eqSaving, setEqSaving] = useState(false);

  const [showMaintModal, setShowMaintModal] = useState(false);
  const [mEquipId, setMEquipId] = useState('');
  const [mType, setMType] = useState('PREVENTIVE');
  const [mDesc, setMDesc] = useState('');
  const [mDowntime, setMDowntime] = useState('0');
  const [mCost, setMCost] = useState('0');
  const [mPerformedBy, setMPerformedBy] = useState('');
  const [mStatus, setMStatus] = useState('OPEN');
  const [mError, setMError] = useState(null);
  const [mSaving, setMSaving] = useState(false);

  const [showCalModal, setShowCalModal] = useState(false);
  const [calEquipId, setCalEquipId] = useState('');
  const [calParam, setCalParam] = useState('');
  const [calStd, setCalStd] = useState('');
  const [calMeasured, setCalMeasured] = useState('');
  const [calTol, setCalTol] = useState('');
  const [calResult, setCalResult] = useState('PASS');
  const [calNextDue, setCalNextDue] = useState('');
  const [calCertRef, setCalCertRef] = useState('');
  const [calError, setCalError] = useState(null);
  const [calSaving, setCalSaving] = useState(false);

  // Tab 6: Deviation & CAPA Modals
  const [showDevModal, setShowDevModal] = useState(false);
  const [devSourceType, setDevSourceType] = useState('WORK_ORDER');
  const [devSourceId, setDevSourceId] = useState('');
  const [devSeverity, setDevSeverity] = useState('MAJOR');
  const [devDesc, setDevDesc] = useState('');
  const [devRootCause, setDevRootCause] = useState('');
  const [devError, setDevError] = useState(null);
  const [devSaving, setDevSaving] = useState(false);

  const [showCapaModal, setShowCapaModal] = useState(false);
  const [capaDevId, setCapaDevId] = useState('');
  const [capaType, setCapaType] = useState('CORRECTIVE');
  const [capaDesc, setCapaDesc] = useState('');
  const [capaDueDate, setCapaDueDate] = useState('');
  const [capaError, setCapaError] = useState(null);
  const [capaSaving, setCapaSaving] = useState(false);

  // Tab 7: Batch Costing
  const [costWoId, setCostWoId] = useState('');
  const [costingData, setCostingData] = useState(null);
  const [costLoading, setCostLoading] = useState(false);
  const [costError, setCostError] = useState(null);
  const [rateLabor, setRateLabor] = useState('0');
  const [ratePower, setRatePower] = useState('0');
  const [rateFuel, setRateFuel] = useState('0');
  const [ratePackaging, setRatePackaging] = useState('0');
  const [rateOverhead, setRateOverhead] = useState('0');
  const [rateByproductCredit, setRateByproductCredit] = useState('0');
  const [rateNotes, setRateNotes] = useState('');
  const [rateSaving, setRateSaving] = useState(false);

  // Tab 8: Vyapar Export
  const [exportFromDate, setExportFromDate] = useState('');
  const [exportToDate, setExportToDate] = useState('');
  const [downloadingKey, setDownloadingKey] = useState(null);
  const [exportError, setExportError] = useState(null);

  // Tab 3 GRN Form State
  const [grnSupplierId, setGrnSupplierId] = useState('');
  const [grnStoreId, setGrnStoreId] = useState('');
  const [grnItemId, setGrnItemId] = useState('');
  const [grnQty, setGrnQty] = useState('500');
  const [grnUom, setGrnUom] = useState('kg');
  const [grnUnitCost, setGrnUnitCost] = useState('85');
  const [grnLotType, setGrnLotType] = useState('RM');

  // Tab 3 Master Data Modals (Supplier & Item)
  const [showSupplierModal, setShowSupplierModal] = useState(false);
  const [supCode, setSupCode] = useState('');
  const [supName, setSupName] = useState('');
  const [supType, setSupType] = useState('SUPPLIER');
  const [supGstin, setSupGstin] = useState('');
  const [supEmail, setSupEmail] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supAddress, setSupAddress] = useState('');
  const [supError, setSupError] = useState(null);
  const [supSaving, setSupSaving] = useState(false);

  const [showItemModal, setShowItemModal] = useState(false);
  const [newItemCode, setNewItemCode] = useState('');
  const [newItemName, setNewItemName] = useState('');
  const [newItemType, setNewItemType] = useState('RM');
  const [newItemUom, setNewItemUom] = useState('kg');
  const [newItemStorage, setNewItemStorage] = useState('TO BE VALIDATED');
  const [newItemShelfLife, setNewItemShelfLife] = useState('');
  const [itemError, setItemError] = useState(null);
  const [itemSaving, setItemSaving] = useState(false);

  // Tab 4 Traceability State
  const [traceQuery, setTraceQuery] = useState('');
  const [genealogy, setGenealogy] = useState(null);
  const [traceError, setTraceError] = useState(null);

  const hasPermission = useCallback(
    (perm) => Boolean(user?.permissions?.includes(perm)),
    [user]
  );

  const showToast = useCallback((type, text) => {
    setToast({ type, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const handleLogout = useCallback(() => {
    localStorage.removeItem('rfai_token');
    localStorage.removeItem('rfai_user');
    setToken(null);
    setUser(null);
    setBatchRecord(null);
    setBackendBanner(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setToken(null);
      setUser(null);
    });
  }, []);

  // Load initial / tab data
  const refreshAllData = useCallback(async () => {
    if (!token || !isOnline) return;

    try {
      const [
        woRes,
        itemRes,
        supRes,
        storeRes,
        machRes,
        bomRes,
        sopRes,
        specRes,
        lotRes,
        fefoRes,
        pendRes,
        equipRes,
        maintLogRes,
        calRes,
        dueRes,
        devRes,
        capaRes,
      ] = await Promise.all([
        apiRequest('/wo').catch((e) => {
          if (e.isNetworkError) throw e;
          return [];
        }),
        apiRequest('/items').catch((e) => {
          if (e.isNetworkError) throw e;
          return [];
        }),
        apiRequest('/partners?partner_type=SUPPLIER').catch(() => []),
        apiRequest('/stores').catch(() => []),
        apiRequest('/machines').catch(() => []),
        apiRequest('/boms').catch(() => []),
        apiRequest('/sops').catch(() => []),
        apiRequest('/specs').catch(() => []),
        apiRequest('/lots').catch(() => []),
        apiRequest('/lots/fefo').catch(() => []),
        apiRequest('/inspections/pending').catch(() => ({
          hold_lots: [],
          pending_inspections: [],
        })),
        apiRequest('/maintenance/equipment').catch(() => []),
        apiRequest('/maintenance/logs').catch(() => []),
        apiRequest('/maintenance/calibrations').catch(() => []),
        apiRequest('/maintenance/due').catch(() => ({
          cutoff_date: '',
          due_pm_equipment: [],
          due_calibrations: [],
        })),
        apiRequest('/capa/deviations').catch(() => []),
        apiRequest('/capa/actions').catch(() => []),
      ]);

      setBackendBanner(null);
      setWorkOrders(Array.isArray(woRes) ? woRes : []);
      setItems(Array.isArray(itemRes) ? itemRes : []);
      setSuppliers(Array.isArray(supRes) ? supRes : []);
      setStores(Array.isArray(storeRes) ? storeRes : []);
      setMachines(Array.isArray(machRes) ? machRes : []);
      setBoms(Array.isArray(bomRes) ? bomRes : []);
      setSops(Array.isArray(sopRes) ? sopRes : []);
      setSpecs(Array.isArray(specRes) ? specRes : []);
      setLots(Array.isArray(lotRes) ? lotRes : []);
      setFefoLots(Array.isArray(fefoRes) ? fefoRes : []);
      setPendingInspections(
        pendRes || { hold_lots: [], pending_inspections: [] }
      );
      setEquipmentList(Array.isArray(equipRes) ? equipRes : []);
      setMaintenanceLogs(Array.isArray(maintLogRes) ? maintLogRes : []);
      setCalibrations(Array.isArray(calRes) ? calRes : []);
      setMaintenanceDue(
        dueRes || { cutoff_date: '', due_pm_equipment: [], due_calibrations: [] }
      );
      setDeviations(Array.isArray(devRes) ? devRes : []);
      setCapaActions(Array.isArray(capaRes) ? capaRes : []);

      if (hasPermission('control_tower:read')) {
        const ct = await apiRequest('/dashboard/control-tower').catch(() => null);
        if (ct) setControlTower(ct);
      }

      if (hasPermission('audit:read')) {
        const logs = await apiRequest('/audit-logs?limit=100').catch(() => []);
        setAuditLogs(Array.isArray(logs) ? logs : []);
      }
    } catch (err) {
      setBackendBanner(
        err.message ||
          'Backend API on http://localhost:8000/api/v1 is unreachable or database is not migrated yet.'
      );
    }
  }, [token, isOnline, hasPermission]);

  // Verify token on mount if present
  useEffect(() => {
    if (!token || !isOnline) return;
    apiRequest('/auth/me')
      .then((me) => {
        setUser(me);
        localStorage.setItem('rfai_user', JSON.stringify(me));
      })
      .catch((err) => {
        if (err.isNetworkError) {
          setBackendBanner(err.message);
        }
      });
  }, [token, isOnline]);

  useEffect(() => {
    if (token) {
      refreshAllData();
    }
  }, [token, refreshAllData]);

  // Derived default selections (avoids synchronous setState in effects)
  const effectiveWoId = selectedWoId || workOrders[0]?.id || '';
  const effectiveSupplierId = grnSupplierId || suppliers[0]?.id || '';
  const effectiveStoreId = grnStoreId || stores[0]?.id || '';
  const effectiveItemId = grnItemId || items[0]?.id || '';

  // Flush outbox when returning online
  const handleFlushOutbox = useCallback(async () => {
    if (getOutbox().length === 0) return;
    setSyncing(true);
    const result = await flushOutbox(apiRequest);
    setOutbox(result.remaining);
    setSyncing(false);

    if (result.error) {
      showToast(
        'error',
        `Sync paused after ${result.flushedCount} item(s): ${result.error.message}`
      );
    } else if (result.flushedCount > 0) {
      showToast(
        'success',
        `Synced ${result.flushedCount} offline request(s) with Idempotency-Key.`
      );
      refreshAllData();
    }
  }, [refreshAllData, showToast]);

  useEffect(() => {
    const onBrowserOnline = () => {
      setIsOnline(true);
      if (token) handleFlushOutbox();
    };
    const onBrowserOffline = () => setIsOnline(false);

    window.addEventListener('online', onBrowserOnline);
    window.addEventListener('offline', onBrowserOffline);
    return () => {
      window.removeEventListener('online', onBrowserOnline);
      window.removeEventListener('offline', onBrowserOffline);
    };
  }, [token, handleFlushOutbox]);

  const handleToggleOnline = async () => {
    const next = !isOnline;
    setIsOnline(next);
    if (next && token) {
      await handleFlushOutbox();
      await refreshAllData();
    }
  };

  // Helper: execute online or enqueue offline
  const executeMutation = async ({ endpoint, method = 'POST', body, label }) => {
    if (!isOnline) {
      const { outbox: nextOutbox } = enqueueMutation({
        endpoint,
        method,
        body,
        label,
      });
      setOutbox(nextOutbox);
      showToast('info', `Offline: Queued "${label}" (${nextOutbox.length} pending).`);
      return { queued: true };
    }

    const idempotencyKey = crypto.randomUUID();
    const data = await apiRequest(endpoint, { method, body, idempotencyKey });
    return { queued: false, data };
  };

  // Login Handler
  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginError(null);
    setLoginLoading(true);
    try {
      const data = await apiRequest('/auth/login', {
        method: 'POST',
        body: { identifier: loginEmail.trim(), password: loginPassword },
      });
      localStorage.setItem('rfai_token', data.access_token);
      localStorage.setItem('rfai_user', JSON.stringify(data.user));
      setToken(data.access_token);
      setUser(data.user);
      setLoginPassword('');
    } catch (err) {
      setLoginError(err.message || 'Login failed');
    } finally {
      setLoginLoading(false);
    }
  };

  // Tab 1: Open Digital Batch Record
  const handleOpenBatchRecord = async (woId) => {
    setBatchRecordLoading(true);
    try {
      const rec = await apiRequest(`/batches/${woId}/digital-record`);
      setBatchRecord(rec);
    } catch (err) {
      showToast('error', err.message);
    } finally {
      setBatchRecordLoading(false);
    }
  };

  // Tab 2: Operator Actions
  const selectedWo = useMemo(
    () => workOrders.find((w) => w.id === effectiveWoId) || null,
    [workOrders, effectiveWoId]
  );

  const filteredFefoLots = useMemo(() => {
    const q = lotSearch.trim().toLowerCase();
    const rawList = fefoLots.length > 0 ? fefoLots : lots.filter((l) => l.qc_status === 'RELEASED');
    const list = rawList.filter((l) => l.lot_type !== 'FG');
    if (!q) return list;
    return list.filter((l) => l.lot_number.toLowerCase().includes(q));
  }, [fefoLots, lots, lotSearch]);

  const effectiveLotId = filteredFefoLots.some((l) => l.id === selectedLotId)
    ? selectedLotId
    : filteredFefoLots[0]?.id || '';

  const effectiveWoItemId =
    woItemId || items.find((i) => i.item_type === 'FG')?.id || items[0]?.id || '';
  const effectiveWoMachineId =
    woMachineId ||
    machines.find((m) => m.machine_code === 'SD-001')?.id ||
    machines[0]?.id ||
    '';
  const effectiveWoBomId = woBomId || boms[0]?.id || '';
  const effectiveWoSopId = woSopId || sops[0]?.id || '';
  const effectiveWoSpecId = woSpecId || specs[0]?.id || '';

  const handleCreateWorkOrder = async (e) => {
    e.preventDefault();
    setWoError(null);
    const qty = Number(woPlannedQty);
    if (
      !effectiveWoItemId ||
      !effectiveWoMachineId ||
      !effectiveWoBomId ||
      !effectiveWoSopId ||
      !effectiveWoSpecId
    ) {
      setWoError('Item, Machine, BOM, SOP, and Product Spec are all required.');
      return;
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      setWoError('Planned quantity must be greater than 0.');
      return;
    }
    if (!isOnline) {
      setWoError('You are offline. Reconnect to create a Work Order.');
      return;
    }
    setWoSaving(true);
    try {
      const mo = await apiRequest('/mo', {
        method: 'POST',
        body: {
          item_id: effectiveWoItemId,
          sales_order_ref: woSalesOrderRef.trim() || null,
          planned_qty: qty,
        },
      });
      const wo = await apiRequest('/wo', {
        method: 'POST',
        body: {
          mo_id: mo.id,
          machine_id: effectiveWoMachineId,
          item_id: effectiveWoItemId,
          bom_id: effectiveWoBomId,
          sop_id: effectiveWoSopId,
          spec_id: effectiveWoSpecId,
          planned_qty: qty,
        },
      });
      await refreshAllData();
      if (wo?.id) {
        setSelectedWoId(wo.id);
      }
      setShowWoModal(false);
      setWoPlannedQty('100');
      setWoSalesOrderRef('');
      showToast('success', `Work Order ${wo.wo_number} created and selected.`);
    } catch (err) {
      setWoError(err.message || 'Failed to create Work Order.');
    } finally {
      setWoSaving(false);
    }
  };

  const handleWoStatus = async (eventType) => {
    if (!selectedWo) return;
    setOperatorAlert(null);
    try {
      const res = await executeMutation({
        endpoint: `/wo/${selectedWo.id}/status`,
        method: 'POST',
        body: { event_type: eventType },
        label: `WO ${selectedWo.wo_number} → ${eventType}`,
      });
      if (!res.queued) {
        showToast('success', `Work Order ${selectedWo.wo_number} status: ${eventType}`);
        await refreshAllData();
      }
    } catch (err) {
      setOperatorAlert({ type: 'error', text: err.message });
    }
  };

  const handleConsumeLot = async (e) => {
    e.preventDefault();
    if (!selectedWo || !effectiveLotId) return;
    setOperatorAlert(null);
    const qty = Number(consumeQty);
    if (!Number.isFinite(qty) || qty <= 0) {
      setOperatorAlert({ type: 'error', text: 'Enter a valid quantity > 0 kg.' });
      return;
    }

    try {
      const res = await executeMutation({
        endpoint: `/wo/${selectedWo.id}/consume`,
        method: 'POST',
        body: {
          lot_id: effectiveLotId,
          qty_issued: qty,
          qty_returned: 0,
        },
        label: `Consume ${qty} kg on ${selectedWo.wo_number}`,
      });
      if (!res.queued) {
        setOperatorAlert({
          type: 'success',
          text: `Consumed ${qty} kg into ${selectedWo.wo_number}. Stock ledger updated.`,
        });
        await refreshAllData();
      }
    } catch (err) {
      setOperatorAlert({ type: 'error', text: err.message });
    }
  };

  const handleLogParameter = async (e) => {
    e.preventDefault();
    if (!selectedWo) return;
    setOperatorAlert(null);
    try {
      const res = await executeMutation({
        endpoint: `/wo/${selectedWo.id}/parameters`,
        method: 'POST',
        body: {
          parameter_name: paramName,
          parameter_value: paramValue,
          uom: paramUom,
        },
        label: `Log ${paramName}=${paramValue} on ${selectedWo.wo_number}`,
      });
      if (!res.queued) {
        setLastParamResult(res.data);
        showToast('success', `Logged ${paramName}: ${paramValue} ${paramUom}`);
        await refreshAllData();
      }
    } catch (err) {
      setOperatorAlert({ type: 'error', text: err.message });
    }
  };

  const handleCompleteBatch = async () => {
    if (!selectedWo) return;
    setOperatorAlert(null);
    try {
      const res = await executeMutation({
        endpoint: `/wo/${selectedWo.id}/complete`,
        method: 'POST',
        body: {
          good_output_qty: Number(goodOutputQty) || 0,
          waste_qty: Number(wasteKg) || 0,
          byproduct_qty: Number(byproductKg) || 0,
          moisture_loss_kg: Number(moistureLossKg) || 0,
          process_loss_kg: Number(processLossKg) || 0,
        },
        label: `Complete WO ${selectedWo.wo_number}`,
      });
      if (!res.queued) {
        setLastMassBalance(res.data);
        showToast(
          'success',
          `Batch completed! Output Lot ${res.data.output_lot_number} created in QC_HOLD.`
        );
        await refreshAllData();
      }
    } catch (err) {
      setOperatorAlert({ type: 'error', text: err.message });
    }
  };

  // Tab 3: Create GRN & QC Disposition
  const handleCreateSupplier = async (e) => {
    e.preventDefault();
    setSupError(null);
    if (!supCode.trim() || !supName.trim()) {
      setSupError('Partner Code and Name are required.');
      return;
    }
    if (!isOnline) {
      setSupError('You are offline. Reconnect to create a new supplier.');
      return;
    }
    setSupSaving(true);
    try {
      const created = await apiRequest('/partners', {
        method: 'POST',
        body: {
          partner_code: supCode.trim().toUpperCase(),
          name: supName.trim(),
          partner_type: supType,
          gstin: supGstin.trim() || null,
          contact_email: supEmail.trim() || null,
          contact_phone: supPhone.trim() || null,
          address: supAddress.trim() || null,
        },
      });
      await refreshAllData();
      if (created?.partner_type === 'SUPPLIER' && created?.id) {
        setGrnSupplierId(created.id);
      }
      setShowSupplierModal(false);
      setSupCode('');
      setSupName('');
      setSupType('SUPPLIER');
      setSupGstin('');
      setSupEmail('');
      setSupPhone('');
      setSupAddress('');
      showToast('success', `Partner "${created.name}" (${created.partner_code}) created.`);
    } catch (err) {
      setSupError(err.message || 'Failed to create partner.');
    } finally {
      setSupSaving(false);
    }
  };

  const handleCreateItem = async (e) => {
    e.preventDefault();
    setItemError(null);
    if (!newItemCode.trim() || !newItemName.trim() || !newItemUom.trim()) {
      setItemError('Item Code, Name, and Base UOM are required.');
      return;
    }
    let shelfLife = null;
    if (newItemShelfLife.trim() !== '') {
      const parsed = Number(newItemShelfLife);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        setItemError('Shelf life (days) must be a positive whole number.');
        return;
      }
      shelfLife = parsed;
    }
    if (!isOnline) {
      setItemError('You are offline. Reconnect to create a new item.');
      return;
    }
    setItemSaving(true);
    try {
      const created = await apiRequest('/items', {
        method: 'POST',
        body: {
          item_code: newItemCode.trim().toUpperCase(),
          name: newItemName.trim(),
          item_type: newItemType,
          base_uom: newItemUom.trim(),
          storage_conditions: newItemStorage.trim() || 'TO BE VALIDATED',
          shelf_life_days: shelfLife,
        },
      });
      await refreshAllData();
      if (created?.id) {
        setGrnItemId(created.id);
        setGrnUom(created.base_uom || 'kg');
      }
      setShowItemModal(false);
      setNewItemCode('');
      setNewItemName('');
      setNewItemType('RM');
      setNewItemUom('kg');
      setNewItemStorage('TO BE VALIDATED');
      setNewItemShelfLife('');
      showToast('success', `Item "${created.name}" (${created.item_code}) created.`);
    } catch (err) {
      setItemError(err.message || 'Failed to create item.');
    } finally {
      setItemSaving(false);
    }
  };

  const handleCreateGrn = async (e) => {
    e.preventDefault();
    if (!effectiveSupplierId || !effectiveStoreId || !effectiveItemId) {
      showToast('error', 'Select Supplier, Store, and Item before creating GRN.');
      return;
    }
    try {
      const res = await executeMutation({
        endpoint: '/grn',
        method: 'POST',
        body: {
          supplier_id: effectiveSupplierId,
          store_id: effectiveStoreId,
          lines: [
            {
              item_id: effectiveItemId,
              received_qty: Number(grnQty),
              uom: grnUom,
              unit_cost: Number(grnUnitCost) || 0,
              lot_type: grnLotType,
            },
          ],
        },
        label: `Create GRN (${grnQty} ${grnUom})`,
      });
      if (!res.queued) {
        showToast('success', `GRN ${res.data.grn_number} created in QC_HOLD.`);
        await refreshAllData();
      }
    } catch (err) {
      showToast('error', err.message);
    }
  };

  const handleQcDisposition = async (lotId, disposition) => {
    try {
      const res = await executeMutation({
        endpoint: '/inspections/incoming',
        method: 'POST',
        body: {
          lot_id: lotId,
          disposition,
          target_location_code: 'RM_STORE',
          remarks: `Disposition ${disposition} via RFAI Web`,
          results: [],
        },
        label: `QC ${disposition} on lot`,
      });
      if (!res.queued) {
        showToast('success', `Lot updated to ${disposition}.`);
        await refreshAllData();
      }
    } catch (err) {
      showToast('error', err.message);
    }
  };

  // Change Password & User Management Handlers
  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwdError(null);
    if (newPwd.length < 8) {
      setPwdError('New password must be at least 8 characters.');
      return;
    }
    if (newPwd !== confirmPwd) {
      setPwdError('New password and confirmation do not match.');
      return;
    }
    if (!isOnline) {
      setPwdError('You are offline. Reconnect to change password.');
      return;
    }
    setPwdSaving(true);
    try {
      await apiRequest('/auth/change-password', {
        method: 'POST',
        body: { current_password: curPwd, new_password: newPwd },
      });
      setShowPwdModal(false);
      setCurPwd('');
      setNewPwd('');
      setConfirmPwd('');
      showToast('success', 'Password updated successfully.');
    } catch (err) {
      setPwdError(err.message || 'Failed to update password.');
    } finally {
      setPwdSaving(false);
    }
  };

  const loadUsersAndRoles = useCallback(async () => {
    setUsersLoading(true);
    setUsersError(null);
    try {
      const [uRes, rRes] = await Promise.all([
        apiRequest('/users'),
        apiRequest('/roles'),
      ]);
      setUsersList(Array.isArray(uRes) ? uRes : []);
      setRolesList(Array.isArray(rRes) ? rRes : []);
    } catch (err) {
      setUsersError(err.message || 'Failed to load users and roles.');
    } finally {
      setUsersLoading(false);
    }
  }, []);

  const openUsersModal = () => {
    setShowUsersModal(true);
    loadUsersAndRoles();
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setUsersError(null);
    if (!newUserEmail.trim() || !newUserName.trim() || newUserPwd.length < 8) {
      setUsersError('Email, Full Name, and Password (min 8 chars) are required.');
      return;
    }
    setCreatingUser(true);
    try {
      const created = await apiRequest('/users', {
        method: 'POST',
        body: {
          email: newUserEmail.trim(),
          full_name: newUserName.trim(),
          password: newUserPwd,
          role_name: newUserRole,
        },
      });
      setNewUserEmail('');
      setNewUserName('');
      setNewUserPwd('');
      showToast('success', `User ${created.email} (${created.role}) created.`);
      await loadUsersAndRoles();
    } catch (err) {
      setUsersError(err.message || 'Failed to create user.');
    } finally {
      setCreatingUser(false);
    }
  };

  const handleToggleUserActive = async (targetUser) => {
    setUsersError(null);
    try {
      const updated = await apiRequest(`/users/${targetUser.id}`, {
        method: 'PATCH',
        body: { is_active: !targetUser.is_active },
      });
      setUsersList((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      showToast(
        'success',
        `${updated.email} is now ${updated.is_active ? 'Active' : 'Inactive'}.`
      );
    } catch (err) {
      setUsersError(err.message || 'Failed to update user status.');
    }
  };

  const handleChangeUserRole = async (targetUser, roleName) => {
    setUsersError(null);
    try {
      const updated = await apiRequest(`/users/${targetUser.id}`, {
        method: 'PATCH',
        body: { role_name: roleName },
      });
      setUsersList((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      showToast('success', `${updated.email} role updated to ${updated.role}.`);
    } catch (err) {
      setUsersError(err.message || 'Failed to update user role.');
    }
  };

  // Tab 4: Traceability Search
  const handleTraceLot = async (e) => {
    if (e) e.preventDefault();
    const q = traceQuery.trim();
    if (!q) return;
    setTraceError(null);
    try {
      const data = await apiRequest(`/traceability/lot/${encodeURIComponent(q)}`);
      setGenealogy(data);
    } catch (err) {
      setGenealogy(null);
      setTraceError(err.message);
    }
  };

  // Item & Machine lookup maps
  const itemMap = useMemo(() => {
    const m = {};
    for (const it of items) m[it.id] = it;
    return m;
  }, [items]);

  const machineMap = useMemo(() => {
    const m = {};
    for (const mc of machines) m[mc.id] = mc;
    return m;
  }, [machines]);

  const equipMap = useMemo(() => {
    const m = {};
    for (const eq of equipmentList) m[eq.id] = eq;
    return m;
  }, [equipmentList]);

  const devMap = useMemo(() => {
    const m = {};
    for (const d of deviations) m[d.id] = d;
    return m;
  }, [deviations]);

  const navGroups = useMemo(
    () => [
      {
        label: 'OPERATIONS',
        items: [
          {
            id: 'control_tower',
            label: 'Control Tower',
            subtitle: 'Management KPIs, Machine Status & Digital Batch Records',
            icon: LayoutDashboard,
          },
          {
            id: 'shop_floor',
            label: 'Operator Tablet',
            subtitle: 'Work Order Execution, FEFO Consumption & Mass Balance',
            icon: Tablet,
          },
        ],
      },
      {
        label: 'STORES & QUALITY',
        items: [
          {
            id: 'stores_qc',
            label: 'GRN & Incoming QC',
            subtitle: 'Goods Receipt, Quarantine & Lot Disposition',
            icon: PackageCheck,
            badge: pendingInspections.hold_lots?.length || 0,
          },
          {
            id: 'capa',
            label: 'Deviation & CAPA',
            subtitle: 'Quality Deviations, Root Cause & Corrective Actions',
            icon: AlertOctagon,
          },
          {
            id: 'audit',
            label: 'Audit & Traceability',
            subtitle: 'Immutable Audit Trail & Lot Genealogy',
            icon: History,
          },
        ],
      },
      {
        label: 'ASSETS & FINANCE',
        items: [
          {
            id: 'maintenance',
            label: 'Maintenance & Cal.',
            subtitle: 'Equipment PM Schedules, Logs & Instrument Calibration',
            icon: Wrench,
          },
          {
            id: 'costing',
            label: 'Batch Costing',
            subtitle: 'Work Order RM & Conversion Costing',
            icon: Calculator,
          },
          {
            id: 'exports',
            label: 'Vyapar Export',
            subtitle: 'Accounting-Ready UTF-8 CSV Downloads',
            icon: Download,
          },
        ],
      },
    ],
    [pendingInspections.hold_lots]
  );

  const activeNavMeta = useMemo(() => {
    for (const grp of navGroups) {
      const found = grp.items.find((i) => i.id === activeTab);
      if (found) return found;
    }
    return navGroups[0].items[0];
  }, [navGroups, activeTab]);

  const effectiveMEquipId = mEquipId || equipmentList[0]?.id || '';
  const effectiveCalEquipId = calEquipId || equipmentList[0]?.id || '';
  const effectiveCapaDevId = capaDevId || deviations[0]?.id || '';
  const effectiveCostWoId = costWoId || workOrders[0]?.id || '';

  // Phase 2: Maintenance & Calibration Handlers
  const handleCreateEquipment = async (e) => {
    e.preventDefault();
    setEqError(null);
    if (!eqCode.trim() || !eqName.trim() || !eqType.trim()) {
      setEqError('Equipment Code, Name, and Asset Type are required.');
      return;
    }
    setEqSaving(true);
    try {
      const created = await apiRequest('/maintenance/equipment', {
        method: 'POST',
        body: {
          equipment_code: eqCode.trim().toUpperCase(),
          name: eqName.trim(),
          line_code: eqLine.trim() || null,
          asset_type: eqType.trim(),
          status: eqStatus,
          next_pm_date: eqNextPm || null,
        },
      });
      setShowEquipModal(false);
      setEqCode('');
      setEqName('');
      setEqLine('');
      setEqNextPm('');
      showToast('success', `Equipment ${created.equipment_code} added.`);
      await refreshAllData();
    } catch (err) {
      setEqError(err.message || 'Failed to add equipment.');
    } finally {
      setEqSaving(false);
    }
  };

  const handleCreateMaintenanceLog = async (e) => {
    e.preventDefault();
    setMError(null);
    if (!effectiveMEquipId || !mDesc.trim()) {
      setMError('Equipment and Description are required.');
      return;
    }
    setMSaving(true);
    try {
      await apiRequest('/maintenance/logs', {
        method: 'POST',
        body: {
          equipment_id: effectiveMEquipId,
          maintenance_type: mType,
          description: mDesc.trim(),
          downtime_minutes: Number(mDowntime) || 0,
          cost: Number(mCost) || 0,
          performed_by: mPerformedBy.trim() || null,
          status: mStatus,
        },
      });
      setShowMaintModal(false);
      setMDesc('');
      setMDowntime('0');
      setMCost('0');
      setMPerformedBy('');
      showToast('success', 'Maintenance log recorded.');
      await refreshAllData();
    } catch (err) {
      setMError(err.message || 'Failed to record maintenance log.');
    } finally {
      setMSaving(false);
    }
  };

  const handleUpdateMaintStatus = async (logId, nextStatus) => {
    try {
      await apiRequest(`/maintenance/logs/${logId}`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      showToast('success', `Maintenance status updated to ${nextStatus}.`);
      await refreshAllData();
    } catch (err) {
      showToast('error', err.message);
    }
  };

  const handleCreateCalibration = async (e) => {
    e.preventDefault();
    setCalError(null);
    if (!effectiveCalEquipId || !calParam.trim() || !calStd.trim() || !calMeasured.trim() || !calTol.trim()) {
      setCalError('All required calibration fields must be filled.');
      return;
    }
    setCalSaving(true);
    try {
      await apiRequest('/maintenance/calibrations', {
        method: 'POST',
        body: {
          equipment_id: effectiveCalEquipId,
          parameter_name: calParam.trim(),
          reference_standard: calStd.trim(),
          measured_value: calMeasured.trim(),
          tolerance: calTol.trim(),
          result: calResult,
          next_due_date: calNextDue || null,
          certificate_ref: calCertRef.trim() || null,
        },
      });
      setShowCalModal(false);
      setCalParam('');
      setCalStd('');
      setCalMeasured('');
      setCalTol('');
      setCalNextDue('');
      setCalCertRef('');
      showToast('success', 'Calibration record saved.');
      await refreshAllData();
    } catch (err) {
      setCalError(err.message || 'Failed to save calibration.');
    } finally {
      setCalSaving(false);
    }
  };

  // Phase 2: Deviation & CAPA Handlers
  const handleCreateDeviation = async (e) => {
    e.preventDefault();
    setDevError(null);
    if (!devSourceId.trim() || !devDesc.trim()) {
      setDevError('Source ID and Description are required.');
      return;
    }
    setDevSaving(true);
    try {
      const created = await apiRequest('/capa/deviations', {
        method: 'POST',
        body: {
          source_type: devSourceType,
          source_id: devSourceId.trim(),
          severity: devSeverity,
          description: devDesc.trim(),
          root_cause: devRootCause.trim() || null,
        },
      });
      setShowDevModal(false);
      setDevSourceId('');
      setDevDesc('');
      setDevRootCause('');
      showToast('success', `Deviation ${created.deviation_code} raised.`);
      await refreshAllData();
    } catch (err) {
      setDevError(err.message || 'Failed to raise deviation.');
    } finally {
      setDevSaving(false);
    }
  };

  const handleUpdateDeviationStatus = async (devId, nextStatus) => {
    try {
      await apiRequest(`/capa/deviations/${devId}`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      showToast('success', `Deviation status updated to ${nextStatus}.`);
      await refreshAllData();
    } catch (err) {
      showToast('error', err.message);
    }
  };

  const handleCreateCapaAction = async (e) => {
    e.preventDefault();
    setCapaError(null);
    if (!effectiveCapaDevId || !capaDesc.trim()) {
      setCapaError('Deviation and Description are required.');
      return;
    }
    setCapaSaving(true);
    try {
      await apiRequest('/capa/actions', {
        method: 'POST',
        body: {
          deviation_id: effectiveCapaDevId,
          action_type: capaType,
          description: capaDesc.trim(),
          due_date: capaDueDate || null,
        },
      });
      setShowCapaModal(false);
      setCapaDesc('');
      setCapaDueDate('');
      showToast('success', 'CAPA action added.');
      await refreshAllData();
    } catch (err) {
      setCapaError(err.message || 'Failed to add CAPA action.');
    } finally {
      setCapaSaving(false);
    }
  };

  const handleUpdateCapaStatus = async (actionId, nextStatus) => {
    try {
      await apiRequest(`/capa/actions/${actionId}`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      showToast('success', `CAPA action status updated to ${nextStatus}.`);
      await refreshAllData();
    } catch (err) {
      showToast('error', err.message);
    }
  };

  // Phase 2: Batch Costing
  const loadWoCosting = useCallback(async (woId) => {
    if (!woId || !token || !isOnline) return;
    setCostLoading(true);
    setCostError(null);
    try {
      const data = await apiRequest(`/costing/wo/${woId}`);
      setCostingData(data);
      const b = data.conversion_breakdown || {};
      setRateLabor(String(b.labor_cost ?? '0'));
      setRatePower(String(b.power_cost ?? '0'));
      setRateFuel(String(b.fuel_gas_cost ?? '0'));
      setRatePackaging(String(b.packaging_cost ?? '0'));
      setRateOverhead(String(b.overhead_cost ?? '0'));
      setRateByproductCredit(String(data.byproduct_credit ?? '0'));
    } catch (err) {
      setCostError(err.message || 'Failed to load batch costing.');
    } finally {
      setCostLoading(false);
    }
  }, [token, isOnline]);

  useEffect(() => {
    if (activeTab === 'costing' && effectiveCostWoId) {
      loadWoCosting(effectiveCostWoId);
    }
  }, [activeTab, effectiveCostWoId, loadWoCosting]);

  const handleSaveConversionRates = async (e) => {
    e.preventDefault();
    if (!effectiveCostWoId) return;
    setCostError(null);
    setRateSaving(true);
    try {
      const updated = await apiRequest(`/costing/wo/${effectiveCostWoId}/rates`, {
        method: 'POST',
        body: {
          labor_cost: Number(rateLabor) || 0,
          power_cost: Number(ratePower) || 0,
          fuel_gas_cost: Number(rateFuel) || 0,
          packaging_cost: Number(ratePackaging) || 0,
          overhead_cost: Number(rateOverhead) || 0,
          byproduct_credit: Number(rateByproductCredit) || 0,
          notes: rateNotes.trim() || null,
        },
      });
      setCostingData(updated);
      showToast('success', `Conversion rates saved for ${updated.wo_number}.`);
    } catch (err) {
      setCostError(err.message || 'Failed to save conversion rates.');
    } finally {
      setRateSaving(false);
    }
  };

  // Phase 2: Vyapar CSV Download (Authenticated Blob)
  const handleDownloadVyaparCsv = async (key, endpoint, filename) => {
    setExportError(null);
    setDownloadingKey(key);
    try {
      const params = new URLSearchParams();
      if (exportFromDate) params.set('from_date', exportFromDate);
      if (exportToDate) params.set('to_date', exportToDate);
      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await fetch(`${API_BASE_URL}${endpoint}${qs}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (!res.ok) {
        let msg = `Export failed (${res.status})`;
        try {
          const j = await res.json();
          if (j?.detail) msg = j.detail;
        } catch {
          // ignore
        }
        throw new Error(msg);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('success', `Downloaded ${filename}`);
    } catch (err) {
      setExportError(err.message || 'Failed to download CSV.');
    } finally {
      setDownloadingKey(null);
    }
  };

  // ================= LOGIN VIEW =================
  if (!token || !user) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 p-7 space-y-5">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-bold shadow-sm">
              <Factory className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                RFAI – Raja Food &amp; Agro Innovations
              </h1>
              <p className="text-xs text-slate-500">
                Phase 1 MES &amp; Quality Control Portal
              </p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Email or Username
              </label>
              <input
                type="text"
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="operator@rfai.local"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Password
              </label>
              <input
                type="password"
                required
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>

            {loginError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs font-semibold flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{loginError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              <span>{loginLoading ? 'Signing in...' : 'Sign In'}</span>
            </button>
          </form>

          {import.meta.env.DEV && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              <div className="font-bold">Dev Mode Seeded Admin Hint:</div>
              <div className="font-mono mt-0.5">
                admin@rfai.local / Admin@1234
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 font-sans flex">
      {/* ================= DESKTOP COLLAPSIBLE LEFT SIDEBAR ================= */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 z-30 bg-slate-900 text-white border-r border-slate-800 transition-all duration-200 ${
          sidebarCollapsed ? 'lg:w-16' : 'lg:w-64'
        }`}
      >
        {/* Brand & Collapse Toggle */}
        <div className="h-16 px-3 flex items-center justify-between border-b border-slate-800 shrink-0">
          {!sidebarCollapsed && (
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-8 w-8 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center font-bold shrink-0">
                <Factory className="w-4 h-4" />
              </div>
              <div className="truncate">
                <div className="text-sm font-bold tracking-tight leading-tight">RFAI MES</div>
                <div className="text-[10px] text-slate-400 truncate">Raja Food &amp; Agro</div>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={`p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer ${
              sidebarCollapsed ? 'mx-auto' : ''
            }`}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* Grouped Navigation */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5">
          {navGroups.map((group) => (
            <div key={group.label} className="space-y-1">
              {!sidebarCollapsed && (
                <div className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  {group.label}
                </div>
              )}
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={sidebarCollapsed ? item.label : undefined}
                    onClick={() => setActiveTab(item.id)}
                    className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      sidebarCollapsed ? 'justify-center' : 'justify-between'
                    } ${
                      active
                        ? 'bg-amber-500 text-slate-950 shadow-sm'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                    </div>
                    {!sidebarCollapsed && item.badge > 0 && (
                      <span
                        className={`px-1.5 py-0.5 text-[10px] rounded-full font-bold ${
                          active
                            ? 'bg-slate-900 text-amber-400'
                            : 'bg-amber-500 text-slate-950'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Pinned Footer Actions */}
        <div className="p-2.5 border-t border-slate-800 space-y-1 shrink-0">
          {hasPermission('masters:write') && (
            <button
              type="button"
              onClick={openUsersModal}
              title={sidebarCollapsed ? 'Users' : undefined}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-semibold text-amber-300 hover:bg-slate-800 cursor-pointer ${
                sidebarCollapsed ? 'justify-center' : ''
              }`}
            >
              <Users className="w-4 h-4 shrink-0" />
              {!sidebarCollapsed && <span>Users</span>}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setPwdError(null);
              setShowPwdModal(true);
            }}
            title={sidebarCollapsed ? 'Change Password' : undefined}
            className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer ${
              sidebarCollapsed ? 'justify-center' : ''
            }`}
          >
            <KeyRound className="w-4 h-4 shrink-0" />
            {!sidebarCollapsed && <span>Change Password</span>}
          </button>
          <button
            type="button"
            onClick={handleLogout}
            title={sidebarCollapsed ? 'Sign Out' : undefined}
            className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-semibold text-rose-300 hover:bg-slate-800 hover:text-rose-200 cursor-pointer ${
              sidebarCollapsed ? 'justify-center' : ''
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!sidebarCollapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* ================= MOBILE / PORTRAIT DRAWER ================= */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        >
          <aside
            className="w-72 h-full bg-slate-900 text-white flex flex-col border-r border-slate-800 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-16 px-4 flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center font-bold">
                  <Factory className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-bold leading-tight">RFAI MES</div>
                  <div className="text-[10px] text-slate-400">Raja Food &amp; Agro</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
              {navGroups.map((group) => (
                <div key={group.label} className="space-y-1">
                  <div className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    {group.label}
                  </div>
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setActiveTab(item.id);
                          setMobileNavOpen(false);
                        }}
                        className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-sm font-semibold cursor-pointer ${
                          active
                            ? 'bg-amber-500 text-slate-950'
                            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <Icon className="w-4 h-4 shrink-0" />
                          <span>{item.label}</span>
                        </div>
                        {item.badge > 0 && (
                          <span
                            className={`px-1.5 py-0.5 text-[10px] rounded-full font-bold ${
                              active
                                ? 'bg-slate-900 text-amber-400'
                                : 'bg-amber-500 text-slate-950'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </nav>

            <div className="p-3 border-t border-slate-800 space-y-1">
              {hasPermission('masters:write') && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileNavOpen(false);
                    openUsersModal();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-semibold text-amber-300 hover:bg-slate-800 cursor-pointer"
                >
                  <Users className="w-4 h-4" />
                  <span>Users</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  setPwdError(null);
                  setShowPwdModal(true);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-semibold text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
                <span>Change Password</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  handleLogout();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-semibold text-rose-300 hover:bg-slate-800 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* ================= CONTENT AREA ================= */}
      <div
        className={`flex-1 flex flex-col min-w-0 transition-all duration-200 ${
          sidebarCollapsed ? 'lg:pl-16' : 'lg:pl-64'
        }`}
      >
        {/* Slim Top Header Bar */}
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 py-3">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden p-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate leading-tight">
                  {activeNavMeta.label}
                </h1>
                <p className="text-xs text-slate-500 truncate">
                  {activeNavMeta.subtitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              {/* Sync Queue Badge */}
              <div
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border ${
                  outbox.length > 0
                    ? 'bg-amber-50 text-amber-800 border-amber-300'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                <span>Sync: {outbox.length} pending</span>
              </div>

              {/* Wi-Fi Online / Offline Toggle */}
              <button
                type="button"
                onClick={handleToggleOnline}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer border ${
                  isOnline
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500'
                    : 'bg-rose-600 hover:bg-rose-500 text-white border-rose-500'
                }`}
              >
                {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
                <span>{isOnline ? 'ONLINE' : 'OFFLINE'}</span>
              </button>

              {/* Logged-in User Info */}
              <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-slate-200">
                <div className="text-right">
                  <div className="text-xs font-bold text-slate-900 leading-tight">
                    {user.email}
                  </div>
                  <div className="text-[11px] text-amber-700 font-semibold">
                    {(user.roles || []).join(', ') || 'User'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </header>

      {/* Graceful Backend / DB Banner */}
      {backendBanner && (
        <div className="max-w-7xl mx-auto px-4 mt-3">
          <div className="bg-amber-50 border border-amber-300 text-amber-950 px-4 py-3 rounded-xl flex items-center justify-between gap-3 text-sm">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
              <span>{backendBanner}</span>
            </div>
            <button
              type="button"
              onClick={refreshAllData}
              className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer shrink-0"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {/* Offline Mode Banner */}
      {!isOnline && (
        <div className="max-w-7xl mx-auto px-4 mt-3">
          <div className="bg-rose-50 border border-rose-300 text-rose-900 px-4 py-2.5 rounded-xl flex items-center gap-2 text-sm font-medium">
            <WifiOff className="w-4 h-4 text-rose-600 shrink-0" />
            <span>
              Offline Mode Active — Mutations are persisted in local outbox with
              Idempotency-Key and will flush sequentially when Wi-Fi returns.
            </span>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="max-w-7xl mx-auto px-4 mt-3">
          <div
            className={`px-4 py-2.5 rounded-xl border flex items-center justify-between text-sm font-medium shadow-sm ${
              toast.type === 'error'
                ? 'bg-rose-50 border-rose-300 text-rose-900'
                : toast.type === 'info'
                ? 'bg-blue-50 border-blue-300 text-blue-900'
                : 'bg-emerald-50 border-emerald-300 text-emerald-900'
            }`}
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{toast.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="cursor-pointer opacity-70 hover:opacity-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-6">
        {/* ================= TAB 1: CONTROL TOWER ================= */}
        {activeTab === 'control_tower' && (
          <div className="space-y-6">
            {!hasPermission('control_tower:read') ? (
              <div className="bg-white rounded-xl border border-slate-200 p-6 text-sm text-slate-600">
                Your role does not include <code className="font-mono">control_tower:read</code>.
              </div>
            ) : (
              <>
                <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-sm">
                    <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wider">
                      <span>Output (Planned vs Actual)</span>
                      <Scale className="w-4 h-4 text-blue-600" />
                    </div>
                    <div className="mt-2 flex items-baseline gap-2">
                      <span className="text-2xl font-bold text-slate-900">
                        {controlTower?.work_orders?.actual_output_kg ?? '0'} kg
                      </span>
                      <span className="text-xs text-slate-500">
                        / {controlTower?.work_orders?.planned_output_kg ?? '0'} kg
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-slate-500">
                      Active WOs: {controlTower?.work_orders?.active ?? 0} · Completed:{' '}
                      {controlTower?.work_orders?.completed ?? 0}
                    </p>
                  </div>

                  <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-sm">
                    <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wider">
                      <span>Avg Batch Yield</span>
                      <Activity className="w-4 h-4 text-emerald-600" />
                    </div>
                    <div className="mt-2 flex items-baseline gap-2">
                      <span className="text-2xl font-bold text-slate-900">
                        {controlTower?.yield_and_losses?.avg_actual_yield_pct ?? '0.00'}%
                      </span>
                      <span className="text-xs text-slate-500">Actual</span>
                    </div>
                    <div className="mt-2 flex items-center gap-1.5">
                      <span className="text-xs text-slate-500">Std Yield:</span>
                      {controlTower?.yield_and_losses?.standard_yield_pct ===
                      'TO BE VALIDATED' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                          <AlertTriangle className="w-3 h-3" />
                          TO BE VALIDATED
                        </span>
                      ) : (
                        <span className="text-xs font-bold text-slate-800">
                          {controlTower?.yield_and_losses?.standard_yield_pct ?? '—'}%
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-sm">
                    <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wider">
                      <span>Pending QC</span>
                      <ClipboardCheck className="w-4 h-4 text-amber-600" />
                    </div>
                    <div className="mt-2 flex items-baseline gap-2">
                      <span className="text-2xl font-bold text-slate-900">
                        {controlTower?.pending_qc_inspections ??
                          pendingInspections.hold_lots?.length ??
                          0}
                      </span>
                      <span className="text-xs text-slate-500">Inspections</span>
                    </div>
                    <p className="mt-2 text-xs text-slate-500">
                      Hold Lots: {controlTower?.qc_hold_stock?.lot_count ?? 0}
                    </p>
                  </div>

                  <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-sm">
                    <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wider">
                      <span>QC Hold Stock</span>
                      <IndianRupee className="w-4 h-4 text-rose-600" />
                    </div>
                    <div className="mt-2 flex items-baseline gap-2">
                      <span className="text-2xl font-bold text-slate-900">
                        {controlTower?.qc_hold_stock?.total_kg ?? '0'} kg
                      </span>
                    </div>
                    <p className="mt-2 text-xs font-semibold text-rose-700">
                      Value: {formatINR(controlTower?.qc_hold_stock?.total_value_inr ?? 0)}
                    </p>
                  </div>
                </section>

                {/* Machine Status Grid */}
                <section className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <Factory className="w-4 h-4 text-slate-600" />
                      Work Centre &amp; Machine Status
                    </h2>
                    <span className="text-xs text-slate-500">
                      {(controlTower?.machines || machines).length} Machines
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {(controlTower?.machines || machines).map((m) => (
                      <div
                        key={m.id}
                        className="rounded-lg border border-slate-200 p-3.5 bg-slate-50/70 flex items-start justify-between gap-2"
                      >
                        <div>
                          <div className="text-xs font-mono font-bold text-slate-500">
                            {m.machine_code}
                          </div>
                          <div className="text-sm font-bold text-slate-900">{m.name}</div>
                          <div className="text-xs text-slate-500 mt-0.5">{m.work_centre}</div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${statusBadgeClass(
                            m.status
                          )}`}
                        >
                          {m.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Work Orders Table */}
                <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200">
                    <h2 className="text-base font-bold text-slate-900">
                      Work Orders &amp; Mass Balance
                    </h2>
                    <p className="text-xs text-slate-500">
                      Click any row to load its Single-Click Digital Batch Record
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500 font-semibold">
                          <th className="py-3 px-4">WO Number</th>
                          <th className="py-3 px-4">Item</th>
                          <th className="py-3 px-4">Machine</th>
                          <th className="py-3 px-4 text-right">Planned (kg)</th>
                          <th className="py-3 px-4 text-right">Actual Good (kg)</th>
                          <th className="py-3 px-4 text-right">Yield %</th>
                          <th className="py-3 px-4">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {workOrders.length === 0 ? (
                          <tr>
                            <td
                              colSpan={7}
                              className="py-6 px-4 text-center text-slate-500 text-sm"
                            >
                              No Work Orders found in database yet.
                            </td>
                          </tr>
                        ) : (
                          workOrders.map((wo) => (
                            <tr
                              key={wo.id}
                              onClick={() => handleOpenBatchRecord(wo.id)}
                              className="hover:bg-amber-50/60 cursor-pointer transition-colors"
                            >
                              <td className="py-3 px-4 font-mono font-bold text-blue-700">
                                {wo.wo_number}
                              </td>
                              <td className="py-3 px-4">
                                {itemMap[wo.item_id]?.name || wo.item_id}
                              </td>
                              <td className="py-3 px-4 font-mono text-xs">
                                {machineMap[wo.machine_id]?.machine_code || wo.machine_id}
                              </td>
                              <td className="py-3 px-4 text-right font-mono">
                                {wo.planned_qty}
                              </td>
                              <td className="py-3 px-4 text-right font-mono font-semibold">
                                {wo.actual_good_qty}
                              </td>
                              <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700">
                                {wo.actual_yield_pct ? `${wo.actual_yield_pct}%` : '—'}
                              </td>
                              <td className="py-3 px-4">
                                <span
                                  className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-bold border ${statusBadgeClass(
                                    wo.status
                                  )}`}
                                >
                                  {wo.status}
                                </span>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              </>
            )}
          </div>
        )}

        {/* ================= TAB 2: SHOP-FLOOR OPERATOR TABLET ================= */}
        {activeTab === 'shop_floor' && (
          <div className="max-w-3xl mx-auto space-y-5">
            {/* Work Order Selector */}
            <section className="bg-slate-900 text-white rounded-2xl p-5 shadow-md border border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-400">
                    Shop-Floor Operator Tablet
                  </div>
                  <h2 className="text-lg font-bold mt-0.5">
                    {selectedWo ? selectedWo.wo_number : 'Select a Work Order'}
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  {selectedWo && (
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-bold border ${statusBadgeClass(
                        selectedWo.status
                      )}`}
                    >
                      {selectedWo.status}
                    </span>
                  )}
                  {(hasPermission('production:execute') || hasPermission('masters:write')) && (
                    <button
                      type="button"
                      onClick={() => {
                        setWoError(null);
                        setShowWoModal(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>New Work Order</span>
                    </button>
                  )}
                </div>
              </div>

              <select
                value={effectiveWoId}
                onChange={(e) => setSelectedWoId(e.target.value)}
                className="w-full min-h-[56px] px-4 rounded-xl bg-slate-800 border border-slate-700 text-white text-sm font-semibold focus:outline-none"
              >
                {workOrders.length === 0 && (
                  <option value="">No Work Orders available</option>
                )}
                {workOrders.map((wo) => (
                  <option key={wo.id} value={wo.id}>
                    {wo.wo_number} — {itemMap[wo.item_id]?.name || 'Item'} [{wo.status}]
                  </option>
                ))}
              </select>

              {selectedWo && hasPermission('production:execute') && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleWoStatus('START')}
                    className="min-h-[56px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Play className="w-4 h-4" />
                    <span>START</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleWoStatus('PAUSE')}
                    className="min-h-[56px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Pause className="w-4 h-4" />
                    <span>PAUSE</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleWoStatus('RESUME')}
                    className="min-h-[56px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>RESUME</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleWoStatus('COMPLETE')}
                    className="min-h-[56px] rounded-xl bg-slate-700 hover:bg-slate-600 text-white font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>MARK DONE</span>
                  </button>
                </div>
              )}
            </section>

            {operatorAlert && (
              <div
                className={`p-4 rounded-xl border-2 flex items-start gap-3 ${
                  operatorAlert.type === 'error'
                    ? 'bg-rose-50 border-rose-500 text-rose-900'
                    : 'bg-emerald-50 border-emerald-500 text-emerald-900'
                }`}
              >
                {operatorAlert.type === 'error' ? (
                  <ShieldAlert className="w-6 h-6 text-rose-600 shrink-0" />
                ) : (
                  <ShieldCheck className="w-6 h-6 text-emerald-600 shrink-0" />
                )}
                <div className="text-sm font-bold">{operatorAlert.text}</div>
              </div>
            )}

            {/* Manual FEFO Lot Selection & Consumption (No QR dependency) */}
            <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3">
              <h3 className="text-base font-bold text-slate-900">
                Material Consumption (FEFO Released Lots)
              </h3>
              <p className="text-xs text-slate-500">
                Search and select a RELEASED lot ordered by FEFO expiry. QC_HOLD and
                REJECTED lots are blocked by the backend.
              </p>

              <form onSubmit={handleConsumeLot} className="space-y-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={lotSearch}
                    onChange={(e) => setLotSearch(e.target.value)}
                    placeholder="Filter lot number..."
                    className="w-full min-h-[56px] pl-10 pr-4 rounded-xl border-2 border-slate-200 bg-slate-50 text-sm font-mono focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <select
                      value={effectiveLotId}
                      onChange={(e) => setSelectedLotId(e.target.value)}
                      className="w-full min-h-[56px] px-3.5 rounded-xl border-2 border-slate-300 bg-white text-sm font-semibold focus:border-blue-600 focus:outline-none"
                    >
                      {filteredFefoLots.length === 0 && (
                        <option value="">No RELEASED lots available</option>
                      )}
                      {filteredFefoLots.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.lot_number} | {l.available_qty_kg} kg | {l.qc_status} | Exp:{' '}
                          {l.expiry_date || 'N/A'}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <input
                      type="number"
                      min="0.001"
                      step="0.001"
                      value={consumeQty}
                      onChange={(e) => setConsumeQty(e.target.value)}
                      placeholder="Qty kg"
                      className="w-full min-h-[56px] px-3.5 rounded-xl border-2 border-slate-300 text-base font-bold font-mono focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </div>

                {hasPermission('production:execute') && (
                  <button
                    type="submit"
                    disabled={!selectedWo || !effectiveLotId}
                    className="w-full min-h-[56px] rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-base cursor-pointer"
                  >
                    CONSUME SELECTED LOT
                  </button>
                )}
              </form>
            </section>

            {/* Process Parameters */}
            <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Thermometer className="w-5 h-5 text-rose-600" />
                  Process Parameters
                </h3>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-300">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {lastParamResult?.validation_status || 'TO BE VALIDATED'}
                </span>
              </div>

              <form onSubmit={handleLogParameter} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <input
                  type="text"
                  value={paramName}
                  onChange={(e) => setParamName(e.target.value)}
                  className="sm:col-span-2 min-h-[56px] px-3.5 rounded-xl border-2 border-slate-300 text-sm font-semibold"
                />
                <div className="relative flex items-center">
                  <input
                    type="text"
                    value={paramValue}
                    onChange={(e) => setParamValue(e.target.value)}
                    className="w-full min-h-[56px] px-3.5 rounded-xl border-2 border-slate-300 text-base font-bold font-mono"
                  />
                  <Droplets className="w-4 h-4 text-blue-500 absolute right-3 pointer-events-none" />
                </div>
                {hasPermission('production:execute') && (
                  <button
                    type="submit"
                    disabled={!selectedWo}
                    className="min-h-[56px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold text-sm cursor-pointer"
                  >
                    LOG PARAM
                  </button>
                )}
              </form>
            </section>

            {/* Mass Balance & Batch Completion */}
            <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Scale className="w-5 h-5 text-emerald-600" />
                Output &amp; Mass Balance Completion
              </h3>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Good Output (kg)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={goodOutputQty}
                    onChange={(e) => setGoodOutputQty(e.target.value)}
                    className="w-full min-h-[56px] px-3 rounded-xl border-2 border-slate-300 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Moisture Loss (kg)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={moistureLossKg}
                    onChange={(e) => setMoistureLossKg(e.target.value)}
                    className="w-full min-h-[56px] px-3 rounded-xl border-2 border-slate-300 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Process Loss (kg)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={processLossKg}
                    onChange={(e) => setProcessLossKg(e.target.value)}
                    className="w-full min-h-[56px] px-3 rounded-xl border-2 border-slate-300 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Waste (kg)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={wasteKg}
                    onChange={(e) => setWasteKg(e.target.value)}
                    className="w-full min-h-[56px] px-3 rounded-xl border-2 border-slate-300 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Byproduct (kg)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={byproductKg}
                    onChange={(e) => setByproductKg(e.target.value)}
                    className="w-full min-h-[56px] px-3 rounded-xl border-2 border-slate-300 font-mono font-bold"
                  />
                </div>
              </div>

              {lastMassBalance && (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 text-xs text-emerald-900 font-mono">
                  Output Lot: <strong>{lastMassBalance.output_lot_number}</strong> (
                  {lastMassBalance.output_qc_status}) · Yield:{' '}
                  <strong>{lastMassBalance.actual_yield_pct ?? 'N/A'}%</strong>
                </div>
              )}

              {hasPermission('production:execute') && (
                <button
                  type="button"
                  disabled={!selectedWo}
                  onClick={handleCompleteBatch}
                  className="w-full min-h-[56px] px-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-base flex items-center justify-center gap-2 shadow-md cursor-pointer"
                >
                  <FileCheck2 className="w-5 h-5" />
                  <span>COMPLETE BATCH &amp; SEND TO FINAL QC</span>
                </button>
              )}
            </section>
          </div>
        )}

        {/* ================= TAB 3: STORES GRN & INCOMING QC ================= */}
        {activeTab === 'stores_qc' && (
          <div className="space-y-6">
            {hasPermission('grn:create') && (
              <section className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <Plus className="w-5 h-5 text-blue-600" />
                    Create Stores GRN (Auto QC_HOLD in QUARANTINE)
                  </h2>
                  {hasPermission('masters:write') && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSupError(null);
                          setShowSupplierModal(true);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold border border-slate-300 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>New Supplier</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setItemError(null);
                          setShowItemModal(true);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold border border-slate-300 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>New Item</span>
                      </button>
                    </div>
                  )}
                </div>
                <form
                  onSubmit={handleCreateGrn}
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
                >
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Supplier
                    </label>
                    <select
                      value={effectiveSupplierId}
                      onChange={(e) => setGrnSupplierId(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                    >
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Store
                    </label>
                    <select
                      value={effectiveStoreId}
                      onChange={(e) => setGrnStoreId(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                    >
                      {stores.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Item
                    </label>
                    <select
                      value={effectiveItemId}
                      onChange={(e) => {
                        setGrnItemId(e.target.value);
                        const it = itemMap[e.target.value];
                        if (it) setGrnUom(it.base_uom);
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                    >
                      {items.map((it) => (
                        <option key={it.id} value={it.id}>
                          {it.item_code} — {it.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Qty ({grnUom})
                    </label>
                    <input
                      type="number"
                      min="0.001"
                      step="0.001"
                      required
                      value={grnQty}
                      onChange={(e) => setGrnQty(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Unit Cost (₹) &amp; Type
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={grnUnitCost}
                        onChange={(e) => setGrnUnitCost(e.target.value)}
                        className="w-1/2 px-2 py-2 rounded-lg border border-slate-300 text-sm font-mono"
                      />
                      <select
                        value={grnLotType}
                        onChange={(e) => setGrnLotType(e.target.value)}
                        className="w-1/2 px-2 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                      >
                        <option value="RM">RM</option>
                        <option value="ADDITIVE">ADDITIVE</option>
                        <option value="PACKAGING">PACKAGING</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <button
                      type="submit"
                      className="w-full py-2 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold cursor-pointer"
                    >
                      + Receive GRN
                    </button>
                  </div>
                </form>
              </section>
            )}

            {/* Lots & Pending QC Disposition */}
            <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200">
                <h2 className="text-base font-bold text-slate-900">
                  Inventory Lots &amp; QC Disposition Queue
                </h2>
                <p className="text-xs text-slate-500">
                  Pending QC Hold lots: {pendingInspections.hold_lots?.length ?? 0}
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500 font-semibold">
                      <th className="py-3 px-4">Lot Number</th>
                      <th className="py-3 px-4">Type</th>
                      <th className="py-3 px-4">Item</th>
                      <th className="py-3 px-4 text-right">Available (kg)</th>
                      <th className="py-3 px-4">QC Status</th>
                      <th className="py-3 px-4">QC Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {lots.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="py-6 px-4 text-center text-slate-500 text-sm"
                        >
                          No lots recorded yet.
                        </td>
                      </tr>
                    ) : (
                      lots.map((lot) => (
                        <tr key={lot.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 font-mono font-bold text-slate-900">
                            {lot.lot_number}
                          </td>
                          <td className="py-3 px-4">
                            <span className="px-2 py-0.5 rounded text-xs font-bold bg-slate-200 text-slate-800">
                              {lot.lot_type}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            {itemMap[lot.item_id]?.name || lot.item_id}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold">
                            {lot.available_qty_kg} kg
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-bold border ${statusBadgeClass(
                                lot.qc_status
                              )}`}
                            >
                              {lot.qc_status}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            {hasPermission('qc:release') ? (
                              <div className="flex flex-wrap gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleQcDisposition(lot.id, 'RELEASED')}
                                  className="px-2.5 py-1 rounded-md text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                                >
                                  RELEASED
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleQcDisposition(lot.id, 'QC_HOLD')}
                                  className="px-2.5 py-1 rounded-md text-xs font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 cursor-pointer"
                                >
                                  QC_HOLD
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleQcDisposition(lot.id, 'REJECTED')}
                                  className="px-2.5 py-1 rounded-md text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
                                >
                                  REJECTED
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleQcDisposition(lot.id, 'REWORK')}
                                  className="px-2.5 py-1 rounded-md text-xs font-bold bg-slate-700 hover:bg-slate-800 text-white cursor-pointer"
                                >
                                  REWORK
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400">QC role required</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* ================= TAB 4: AUDIT & TRACEABILITY ================= */}
        {activeTab === 'audit' && (
          <div className="space-y-6">
            <section className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
              <h2 className="text-base font-bold text-slate-900 mb-3 flex items-center gap-2">
                <Layers className="w-5 h-5 text-blue-600" />
                Forward &amp; Backward Lot Genealogy Traceability
              </h2>

              <form onSubmit={handleTraceLot} className="flex flex-wrap gap-2 mb-4">
                <div className="relative flex-1 min-w-[240px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={traceQuery}
                    onChange={(e) => setTraceQuery(e.target.value)}
                    placeholder="Enter exact Lot Number (e.g. GRN-202612-MNG-001)..."
                    className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold cursor-pointer"
                >
                  Trace Lot
                </button>
              </form>

              {traceError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold mb-3">
                  {traceError}
                </div>
              )}

              {genealogy && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
                  <div className="bg-white p-3.5 rounded-lg border border-slate-200">
                    <div className="text-xs font-bold uppercase text-slate-500 mb-2">
                      Backward Trace (Source)
                    </div>
                    <pre className="text-xs font-mono text-slate-700 whitespace-pre-wrap break-all">
                      {JSON.stringify(genealogy.backward_trace, null, 2)}
                    </pre>
                  </div>
                  <div className="bg-white p-3.5 rounded-lg border border-blue-200">
                    <div className="text-xs font-bold uppercase text-blue-600 mb-2 flex items-center gap-1">
                      <ArrowRight className="w-3.5 h-3.5" />
                      Target Lot
                    </div>
                    <div className="font-mono font-bold text-sm text-slate-900">
                      {genealogy.lot.lot_number}
                    </div>
                    <div className="text-xs text-slate-600 mt-1">
                      {genealogy.lot.item_name} ({genealogy.lot.lot_type})
                    </div>
                    <span
                      className={`mt-2 inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold border ${statusBadgeClass(
                        genealogy.lot.qc_status
                      )}`}
                    >
                      {genealogy.lot.qc_status}
                    </span>
                  </div>
                  <div className="bg-white p-3.5 rounded-lg border border-emerald-200">
                    <div className="text-xs font-bold uppercase text-emerald-700 mb-2 flex items-center gap-1">
                      <ArrowRight className="w-3.5 h-3.5" />
                      Forward Trace (Downstream)
                    </div>
                    <pre className="text-xs font-mono text-slate-700 whitespace-pre-wrap break-all">
                      {JSON.stringify(genealogy.forward_trace, null, 2)}
                    </pre>
                  </div>
                </div>
              )}
            </section>

            {/* Audit Logs */}
            <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <History className="w-5 h-5 text-slate-600" />
                  Immutable Audit Trail ({auditLogs.length})
                </h2>
              </div>
              {!hasPermission('audit:read') ? (
                <div className="p-5 text-sm text-slate-500">
                  Requires <code className="font-mono">audit:read</code> permission.
                </div>
              ) : (
                <div className="divide-y divide-slate-200 max-h-[460px] overflow-y-auto">
                  {auditLogs.map((entry) => (
                    <div
                      key={entry.id}
                      className="px-5 py-3 flex flex-wrap items-start justify-between gap-2 text-sm hover:bg-slate-50"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs text-slate-500">
                            {new Date(entry.created_at).toLocaleString('en-IN')}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[11px] font-bold text-slate-700">
                            {entry.entity_name} · {entry.action}
                          </span>
                          <span className="font-mono text-xs font-bold text-blue-700">
                            {entry.entity_id}
                          </span>
                        </div>
                        {entry.reason && (
                          <p className="text-xs text-slate-600">Reason: {entry.reason}</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* ================= TAB 5: MAINTENANCE & CALIBRATION ================= */}
        {activeTab === 'maintenance' && (
          <div className="space-y-6">
            {/* Due / Overdue Banner */}
            {(maintenanceDue.due_pm_equipment?.length > 0 ||
              maintenanceDue.due_calibrations?.length > 0) && (
              <div className="bg-amber-50 border border-amber-300 text-amber-950 rounded-xl p-4 flex items-start gap-3">
                <CalendarClock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="text-sm space-y-1">
                  <div className="font-bold">
                    Upcoming / Overdue PM &amp; Calibrations (Cutoff:{' '}
                    {maintenanceDue.cutoff_date})
                  </div>
                  <div className="text-xs text-amber-900">
                    PM Due: {maintenanceDue.due_pm_equipment?.length || 0} equipment asset(s) ·
                    Calibrations Due: {maintenanceDue.due_calibrations?.length || 0} instrument(s)
                  </div>
                </div>
              </div>
            )}

            {/* Equipment Assets */}
            <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Wrench className="w-4 h-4 text-slate-600" />
                  Equipment Assets ({equipmentList.length})
                </h2>
                {hasPermission('masters:write') && (
                  <button
                    type="button"
                    onClick={() => {
                      setEqError(null);
                      setShowEquipModal(true);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Equipment</span>
                  </button>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500 font-semibold">
                      <th className="py-3 px-4">Code</th>
                      <th className="py-3 px-4">Name</th>
                      <th className="py-3 px-4">Line</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Last PM</th>
                      <th className="py-3 px-4">Next PM</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {equipmentList.map((eq) => (
                      <tr key={eq.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono font-bold text-slate-900">
                          {eq.equipment_code}
                        </td>
                        <td className="py-3 px-4 font-semibold">{eq.name}</td>
                        <td className="py-3 px-4 font-mono text-xs">{eq.line_code || '—'}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                              eq.status === 'OPERATIONAL'
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                : eq.status === 'MAINTENANCE'
                                ? 'bg-amber-100 text-amber-800 border-amber-300'
                                : 'bg-rose-100 text-rose-800 border-rose-300'
                            }`}
                          >
                            {eq.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs">{eq.last_pm_date || '—'}</td>
                        <td className="py-3 px-4 font-mono text-xs">{eq.next_pm_date || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Maintenance Logs */}
            <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-900">
                  Maintenance Logs ({maintenanceLogs.length})
                </h2>
                {(hasPermission('maintenance:manage') || hasPermission('masters:write')) && (
                  <button
                    type="button"
                    onClick={() => {
                      setMError(null);
                      setShowMaintModal(true);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Log Maintenance</span>
                  </button>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500 font-semibold">
                      <th className="py-3 px-4">Equipment</th>
                      <th className="py-3 px-4">Type</th>
                      <th className="py-3 px-4">Description</th>
                      <th className="py-3 px-4 text-right">Downtime</th>
                      <th className="py-3 px-4 text-right">Cost</th>
                      <th className="py-3 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {maintenanceLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono font-bold text-xs">
                          {equipMap[log.equipment_id]?.equipment_code || log.equipment_id}
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold">{log.maintenance_type}</td>
                        <td className="py-3 px-4 text-xs">{log.description}</td>
                        <td className="py-3 px-4 text-right font-mono text-xs">
                          {log.downtime_minutes} min
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs">
                          {formatINR(log.cost)}
                        </td>
                        <td className="py-3 px-4">
                          {hasPermission('maintenance:manage') || hasPermission('masters:write') ? (
                            <select
                              value={log.status}
                              onChange={(e) => handleUpdateMaintStatus(log.id, e.target.value)}
                              className="px-2 py-1 rounded border border-slate-300 bg-white text-xs font-bold"
                            >
                              <option value="OPEN">OPEN</option>
                              <option value="IN_PROGRESS">IN_PROGRESS</option>
                              <option value="COMPLETED">COMPLETED</option>
                            </select>
                          ) : (
                            <span className="text-xs font-bold">{log.status}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Calibration Records */}
            <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-900">
                  Calibration Records ({calibrations.length})
                </h2>
                {(hasPermission('maintenance:manage') || hasPermission('masters:write')) && (
                  <button
                    type="button"
                    onClick={() => {
                      setCalError(null);
                      setShowCalModal(true);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Log Calibration</span>
                  </button>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500 font-semibold">
                      <th className="py-3 px-4">Equipment</th>
                      <th className="py-3 px-4">Parameter</th>
                      <th className="py-3 px-4">Measured / Tol</th>
                      <th className="py-3 px-4">Result</th>
                      <th className="py-3 px-4">Next Due</th>
                      <th className="py-3 px-4">Certificate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {calibrations.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono font-bold text-xs">
                          {equipMap[c.equipment_id]?.equipment_code || c.equipment_id}
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold">{c.parameter_name}</td>
                        <td className="py-3 px-4 font-mono text-xs">
                          {c.measured_value} ({c.tolerance})
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-xs font-bold border ${
                              c.result === 'PASS'
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                : 'bg-rose-100 text-rose-800 border-rose-300'
                            }`}
                          >
                            {c.result}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs">{c.next_due_date || '—'}</td>
                        <td className="py-3 px-4 font-mono text-xs">{c.certificate_ref || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* ================= TAB 6: DEVIATION & CAPA ================= */}
        {activeTab === 'capa' && (
          <div className="space-y-6">
            {/* Deviations Table */}
            <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <AlertOctagon className="w-4 h-4 text-rose-600" />
                  Deviations ({deviations.length})
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setDevError(null);
                    setShowDevModal(true);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Raise Deviation</span>
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500 font-semibold">
                      <th className="py-3 px-4">Code</th>
                      <th className="py-3 px-4">Source</th>
                      <th className="py-3 px-4">Severity</th>
                      <th className="py-3 px-4">Description &amp; Root Cause</th>
                      <th className="py-3 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {deviations.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-slate-500 text-sm">
                          No deviations logged yet.
                        </td>
                      </tr>
                    ) : (
                      deviations.map((d) => (
                        <tr key={d.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 font-mono font-bold text-xs">
                            {d.deviation_code}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs">
                            {d.source_type}: {d.source_id}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full text-xs font-bold border ${
                                d.severity === 'CRITICAL'
                                  ? 'bg-rose-100 text-rose-800 border-rose-300'
                                  : d.severity === 'MAJOR'
                                  ? 'bg-amber-100 text-amber-800 border-amber-300'
                                  : 'bg-slate-100 text-slate-700 border-slate-300'
                              }`}
                            >
                              {d.severity}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-xs">
                            <div className="font-semibold text-slate-900">{d.description}</div>
                            {d.root_cause && (
                              <div className="text-slate-500 mt-0.5">
                                Root Cause: {d.root_cause}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <select
                              value={d.status}
                              onChange={(e) => handleUpdateDeviationStatus(d.id, e.target.value)}
                              className="px-2 py-1 rounded border border-slate-300 bg-white text-xs font-bold"
                            >
                              <option value="OPEN">OPEN</option>
                              <option value="INVESTIGATING">INVESTIGATING</option>
                              <option value="CAPA_PENDING">CAPA_PENDING</option>
                              <option value="CLOSED">CLOSED</option>
                            </select>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* CAPA Actions Table */}
            <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-900">
                  CAPA Actions ({capaActions.length})
                </h2>
                <button
                  type="button"
                  disabled={deviations.length === 0}
                  onClick={() => {
                    setCapaError(null);
                    setShowCapaModal(true);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add CAPA Action</span>
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500 font-semibold">
                      <th className="py-3 px-4">Deviation</th>
                      <th className="py-3 px-4">Type</th>
                      <th className="py-3 px-4">Action Description</th>
                      <th className="py-3 px-4">Due Date</th>
                      <th className="py-3 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {capaActions.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-slate-500 text-sm">
                          No CAPA actions recorded yet.
                        </td>
                      </tr>
                    ) : (
                      capaActions.map((a) => (
                        <tr key={a.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 font-mono text-xs font-bold">
                            {devMap[a.deviation_id]?.deviation_code || a.deviation_id}
                          </td>
                          <td className="py-3 px-4 text-xs font-semibold">{a.action_type}</td>
                          <td className="py-3 px-4 text-xs">{a.description}</td>
                          <td className="py-3 px-4 font-mono text-xs">{a.due_date || '—'}</td>
                          <td className="py-3 px-4">
                            <select
                              value={a.status}
                              onChange={(e) => handleUpdateCapaStatus(a.id, e.target.value)}
                              className="px-2 py-1 rounded border border-slate-300 bg-white text-xs font-bold"
                            >
                              <option value="OPEN">OPEN</option>
                              <option value="IN_PROGRESS">IN_PROGRESS</option>
                              <option value="VERIFIED">VERIFIED</option>
                              <option value="CLOSED">CLOSED</option>
                            </select>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* ================= TAB 7: BATCH COSTING ================= */}
        {activeTab === 'costing' && (
          <div className="space-y-6">
            <section className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Calculator className="w-5 h-5 text-blue-600" />
                  Work Order Conversion Costing
                </h2>
                {costingData?.validation_status === 'TO_BE_VALIDATED' && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-300">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    TO_BE_VALIDATED
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-3 items-center">
                <select
                  value={effectiveCostWoId}
                  onChange={(e) => setCostWoId(e.target.value)}
                  className="flex-1 min-w-[240px] px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-semibold"
                >
                  {workOrders.length === 0 && <option value="">No Work Orders</option>}
                  {workOrders.map((wo) => (
                    <option key={wo.id} value={wo.id}>
                      {wo.wo_number} — {itemMap[wo.item_id]?.name || 'Item'} [{wo.status}]
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => loadWoCosting(effectiveCostWoId)}
                  disabled={!effectiveCostWoId || costLoading}
                  className="px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                >
                  {costLoading ? 'Refreshing...' : 'Refresh Costing'}
                </button>
              </div>

              {costError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs font-semibold">
                  {costError}
                </div>
              )}

              {costingData && (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                    <div className="text-[11px] font-bold text-slate-500 uppercase">RM Cost</div>
                    <div className="text-base font-bold font-mono mt-1">
                      {formatINR(costingData.total_rm_cost)}
                    </div>
                  </div>
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                    <div className="text-[11px] font-bold text-slate-500 uppercase">
                      Conversion Cost
                    </div>
                    <div className="text-base font-bold font-mono mt-1">
                      {formatINR(costingData.total_conversion_cost)}
                    </div>
                  </div>
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                    <div className="text-[11px] font-bold text-slate-500 uppercase">
                      Byproduct Credit
                    </div>
                    <div className="text-base font-bold font-mono text-emerald-700 mt-1">
                      -{formatINR(costingData.byproduct_credit)}
                    </div>
                  </div>
                  <div className="bg-slate-900 text-white p-3 rounded-xl">
                    <div className="text-[11px] font-bold text-slate-400 uppercase">
                      Total Batch Cost
                    </div>
                    <div className="text-base font-bold font-mono mt-1">
                      {formatINR(costingData.total_batch_cost)}
                    </div>
                  </div>
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                    <div className="text-[11px] font-bold text-slate-500 uppercase">
                      Actual Yield
                    </div>
                    <div className="text-base font-bold font-mono mt-1">
                      {costingData.actual_yield_kg} kg
                    </div>
                  </div>
                  <div className="bg-emerald-50 p-3 rounded-xl border border-emerald-200">
                    <div className="text-[11px] font-bold text-emerald-700 uppercase">
                      Cost / kg FG
                    </div>
                    <div className="text-base font-bold font-mono text-emerald-900 mt-1">
                      {costingData.cost_per_kg_fg != null
                        ? formatINR(costingData.cost_per_kg_fg)
                        : '—'}
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* Edit Conversion Rates Form */}
            {(hasPermission('masters:write') || hasPermission('accounts:read')) && (
              <section className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
                <h3 className="text-base font-bold text-slate-900 mb-3">
                  Configure Conversion Cost Rates (₹)
                </h3>
                <form
                  onSubmit={handleSaveConversionRates}
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end"
                >
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Labor (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={rateLabor}
                      onChange={(e) => setRateLabor(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Power / Utilities (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={ratePower}
                      onChange={(e) => setRatePower(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Fuel / Gas (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={rateFuel}
                      onChange={(e) => setRateFuel(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Packaging (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={ratePackaging}
                      onChange={(e) => setRatePackaging(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Overhead (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={rateOverhead}
                      onChange={(e) => setRateOverhead(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Byproduct Credit (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={rateByproductCredit}
                      onChange={(e) => setRateByproductCredit(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Notes
                    </label>
                    <input
                      type="text"
                      value={rateNotes}
                      onChange={(e) => setRateNotes(e.target.value)}
                      placeholder="Shift A actuals"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <button
                      type="submit"
                      disabled={!effectiveCostWoId || rateSaving}
                      className="w-full py-2 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-bold cursor-pointer"
                    >
                      {rateSaving ? 'Saving...' : 'Save Rates'}
                    </button>
                  </div>
                </form>
              </section>
            )}
          </div>
        )}

        {/* ================= TAB 8: VYAPAR CSV EXPORT ================= */}
        {activeTab === 'exports' && (
          <div className="space-y-6">
            <section className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
              <div>
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Download className="w-5 h-5 text-blue-600" />
                  Vyapar Accounting CSV Export Bridge
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Download UTF-8 CSV files formatted for Vyapar accounting import.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-lg">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    From Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={exportFromDate}
                    onChange={(e) => setExportFromDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    To Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={exportToDate}
                    onChange={(e) => setExportToDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>

              {exportError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs font-semibold">
                  {exportError}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                {[
                  {
                    key: 'purchases',
                    title: 'Purchases (GRN)',
                    desc: 'GRN receipts with supplier GSTIN, invoice/GRN ref, item, lot, qty, and amount.',
                    endpoint: '/exports/vyapar/purchases',
                    filename: 'vyapar_purchases.csv',
                  },
                  {
                    key: 'inventory',
                    title: 'Released Inventory',
                    desc: 'Current QC-released stock summary by item, lot number, cost, and expiry.',
                    endpoint: '/exports/vyapar/inventory',
                    filename: 'vyapar_inventory.csv',
                  },
                  {
                    key: 'sales',
                    title: 'Sales-Ready FG',
                    desc: 'Released Finished Goods (FG) lots ready for customer dispatch and invoicing.',
                    endpoint: '/exports/vyapar/sales-ready',
                    filename: 'vyapar_sales_ready.csv',
                  },
                ].map((card) => (
                  <div
                    key={card.key}
                    className="rounded-xl border border-slate-200 p-4 bg-slate-50/70 flex flex-col justify-between gap-4"
                  >
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">{card.title}</h3>
                      <p className="text-xs text-slate-600 mt-1">{card.desc}</p>
                    </div>
                    <button
                      type="button"
                      disabled={downloadingKey === card.key}
                      onClick={() =>
                        handleDownloadVyaparCsv(card.key, card.endpoint, card.filename)
                      }
                      className="w-full py-2.5 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>
                        {downloadingKey === card.key
                          ? 'Downloading...'
                          : `Download ${card.filename}`}
                      </span>
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </main>
      </div>

      {/* ================= SINGLE-CLICK DIGITAL BATCH RECORD DRAWER ================= */}
      {(batchRecord || batchRecordLoading) && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-end"
          onClick={() => setBatchRecord(null)}
        >
          <div
            className="bg-white w-full max-w-2xl h-full overflow-y-auto shadow-2xl p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-blue-600">
                  Single-Click Digital Batch Record
                </span>
                <h3 className="text-xl font-bold font-mono text-slate-900 mt-0.5">
                  {batchRecord?.work_order?.wo_number || 'Loading...'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setBatchRecord(null)}
                className="p-2 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {batchRecordLoading ? (
              <div className="text-sm text-slate-500 py-8 text-center">
                Loading Digital Batch Record...
              </div>
            ) : (
              batchRecord && (
                <div className="space-y-4 text-sm">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
                      <div className="text-xs text-slate-500">MO / Sales Order</div>
                      <div className="font-mono font-bold">
                        {batchRecord.manufacturing_order?.mo_number} ·{' '}
                        {batchRecord.manufacturing_order?.sales_order_ref || '—'}
                      </div>
                    </div>
                    <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
                      <div className="text-xs text-slate-500">Machine</div>
                      <div className="font-mono font-bold">
                        {batchRecord.work_order?.machine_code}
                      </div>
                    </div>
                  </div>

                  <div>
                    <h4 className="text-xs font-bold uppercase text-slate-500 mb-1.5">
                      Locked Master Versions
                    </h4>
                    <div className="flex flex-wrap gap-2 font-mono text-xs">
                      <span className="px-2.5 py-1 rounded bg-slate-100 border border-slate-200">
                        BOM: {batchRecord.locked_bom?.bom_code} v
                        {batchRecord.locked_bom?.version}
                      </span>
                      <span className="px-2.5 py-1 rounded bg-slate-100 border border-slate-200">
                        SOP: {batchRecord.locked_sop?.sop_number} v
                        {batchRecord.locked_sop?.version}
                      </span>
                      <span className="px-2.5 py-1 rounded bg-slate-100 border border-slate-200">
                        Spec: {batchRecord.locked_spec?.spec_code} v
                        {batchRecord.locked_spec?.version}
                      </span>
                    </div>
                  </div>

                  <div>
                    <h4 className="text-xs font-bold uppercase text-slate-500 mb-1.5">
                      Consumed Materials ({batchRecord.consumed_materials?.length || 0})
                    </h4>
                    <div className="space-y-1.5">
                      {(batchRecord.consumed_materials || []).map((c, idx) => (
                        <div
                          key={idx}
                          className="flex justify-between p-2.5 rounded-lg border border-slate-200 text-xs font-mono"
                        >
                          <span>
                            {c.lot_number} — {c.item_name}
                          </span>
                          <span className="font-bold">{c.net_qty} kg</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="bg-slate-900 text-white p-4 rounded-xl space-y-1.5 text-xs font-mono">
                    <div className="flex justify-between">
                      <span>Total Input:</span>
                      <span>{batchRecord.mass_balance?.total_input_kg} kg</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Actual Good Output:</span>
                      <span>{batchRecord.mass_balance?.actual_good_qty} kg</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Moisture Loss:</span>
                      <span>{batchRecord.mass_balance?.moisture_loss_kg} kg</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Process Loss:</span>
                      <span>{batchRecord.mass_balance?.process_loss_kg} kg</span>
                    </div>
                    <div className="flex justify-between pt-2 border-t border-slate-700 text-sm font-bold text-emerald-400">
                      <span>Actual Yield:</span>
                      <span>{batchRecord.mass_balance?.actual_yield_pct ?? '—'}%</span>
                    </div>
                  </div>
                </div>
              )
            )}
          </div>
        </div>
      )}
      {/* ================= NEW SUPPLIER MODAL ================= */}
      {showSupplierModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowSupplierModal(false)}
        >
          <div
            className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-slate-200 p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                Create New Supplier / Partner
              </h3>
              <button
                type="button"
                onClick={() => setShowSupplierModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {supError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs font-semibold flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{supError}</span>
              </div>
            )}

            <form onSubmit={handleCreateSupplier} className="space-y-3 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Partner Code *
                  </label>
                  <input
                    type="text"
                    required
                    value={supCode}
                    onChange={(e) => setSupCode(e.target.value)}
                    placeholder="SUP-KONKAN-01"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Partner Type *
                  </label>
                  <select
                    value={supType}
                    onChange={(e) => setSupType(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                  >
                    <option value="SUPPLIER">SUPPLIER</option>
                    <option value="CUSTOMER">CUSTOMER</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Supplier / Partner Name *
                </label>
                <input
                  type="text"
                  required
                  value={supName}
                  onChange={(e) => setSupName(e.target.value)}
                  placeholder="Konkan Agro Farms Pvt Ltd"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    GSTIN
                  </label>
                  <input
                    type="text"
                    value={supGstin}
                    onChange={(e) => setSupGstin(e.target.value)}
                    placeholder="27AABCK1234A1Z5"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Contact Phone
                  </label>
                  <input
                    type="text"
                    value={supPhone}
                    onChange={(e) => setSupPhone(e.target.value)}
                    placeholder="+91-9822000000"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Contact Email
                </label>
                <input
                  type="email"
                  value={supEmail}
                  onChange={(e) => setSupEmail(e.target.value)}
                  placeholder="orders@konkanagro.in"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Address
                </label>
                <input
                  type="text"
                  value={supAddress}
                  onChange={(e) => setSupAddress(e.target.value)}
                  placeholder="MIDC Ratnagiri, Maharashtra"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSupplierModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={supSaving}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                >
                  {supSaving ? 'Saving...' : 'Create Supplier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= NEW ITEM MODAL ================= */}
      {showItemModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowItemModal(false)}
        >
          <div
            className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-slate-200 p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                Create New Master Item
              </h3>
              <button
                type="button"
                onClick={() => setShowItemModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {itemError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs font-semibold flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{itemError}</span>
              </div>
            )}

            <form onSubmit={handleCreateItem} className="space-y-3 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Item Code *
                  </label>
                  <input
                    type="text"
                    required
                    value={newItemCode}
                    onChange={(e) => setNewItemCode(e.target.value)}
                    placeholder="RM-CHI-01"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Item Type *
                  </label>
                  <select
                    value={newItemType}
                    onChange={(e) => setNewItemType(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                  >
                    <option value="RM">RM (Raw Material)</option>
                    <option value="ADDITIVE">ADDITIVE</option>
                    <option value="PACKAGING">PACKAGING</option>
                    <option value="WIP">WIP</option>
                    <option value="FG">FG (Finished Good)</option>
                    <option value="CONSUMABLE">CONSUMABLE</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Item Name *
                </label>
                <input
                  type="text"
                  required
                  value={newItemName}
                  onChange={(e) => setNewItemName(e.target.value)}
                  placeholder="Fresh Chikoo (Sapota Grade-A)"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Base UOM *
                  </label>
                  <input
                    type="text"
                    required
                    value={newItemUom}
                    onChange={(e) => setNewItemUom(e.target.value)}
                    placeholder="kg"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Shelf Life (days)
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={newItemShelfLife}
                    onChange={(e) => setNewItemShelfLife(e.target.value)}
                    placeholder="365"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Storage Conditions
                </label>
                <input
                  type="text"
                  value={newItemStorage}
                  onChange={(e) => setNewItemStorage(e.target.value)}
                  placeholder="TO BE VALIDATED"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowItemModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={itemSaving}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                >
                  {itemSaving ? 'Saving...' : 'Create Item'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* ================= NEW WORK ORDER MODAL ================= */}
      {showWoModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowWoModal(false)}
        >
          <div
            className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-slate-200 p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                Create Manufacturing &amp; Work Order
              </h3>
              <button
                type="button"
                onClick={() => setShowWoModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {woError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs font-semibold flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{woError}</span>
              </div>
            )}

            <form onSubmit={handleCreateWorkOrder} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Output Item *
                </label>
                <select
                  value={effectiveWoItemId}
                  onChange={(e) => setWoItemId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                >
                  {items.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.item_code} — {it.name} ({it.item_type})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Machine / Line *
                  </label>
                  <select
                    value={effectiveWoMachineId}
                    onChange={(e) => setWoMachineId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                  >
                    {machines.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.machine_code} — {m.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Planned Qty (kg) *
                  </label>
                  <input
                    type="number"
                    min="0.001"
                    step="0.001"
                    required
                    value={woPlannedQty}
                    onChange={(e) => setWoPlannedQty(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Locked BOM *
                  </label>
                  <select
                    value={effectiveWoBomId}
                    onChange={(e) => setWoBomId(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                  >
                    {boms.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.bom_code} v{b.version}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Locked SOP *
                  </label>
                  <select
                    value={effectiveWoSopId}
                    onChange={(e) => setWoSopId(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                  >
                    {sops.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.sop_number} v{s.version}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Locked Spec *
                  </label>
                  <select
                    value={effectiveWoSpecId}
                    onChange={(e) => setWoSpecId(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                  >
                    {specs.map((sp) => (
                      <option key={sp.id} value={sp.id}>
                        {sp.spec_code} v{sp.version}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Sales Order Ref (Optional)
                </label>
                <input
                  type="text"
                  value={woSalesOrderRef}
                  onChange={(e) => setWoSalesOrderRef(e.target.value)}
                  placeholder="SO-2612-002"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowWoModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={woSaving}
                  className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-slate-950 text-xs font-bold cursor-pointer"
                >
                  {woSaving ? 'Creating...' : 'Create Work Order'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* ================= CHANGE PASSWORD MODAL ================= */}
      {showPwdModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowPwdModal(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-blue-600" />
                <span>Change Password</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowPwdModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {pwdError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs font-semibold flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{pwdError}</span>
              </div>
            )}

            <form onSubmit={handleChangePassword} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Current Password *
                </label>
                <input
                  type="password"
                  required
                  value={curPwd}
                  onChange={(e) => setCurPwd(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  New Password (min 8 chars) *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Confirm New Password *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPwd}
                  onChange={(e) => setConfirmPwd(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPwdModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={pwdSaving}
                  className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                >
                  {pwdSaving ? 'Updating...' : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= USER MANAGEMENT MODAL (ADMIN) ================= */}
      {showUsersModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowUsersModal(false)}
        >
          <div
            className="bg-white w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl shadow-2xl border border-slate-200 p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Users className="w-5 h-5 text-blue-600" />
                  <span>User &amp; Role Management</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Create individual operator, QC, Stores, and Management accounts
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowUsersModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {usersError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs font-semibold flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{usersError}</span>
              </div>
            )}

            {/* + New User Form */}
            <form
              onSubmit={handleCreateUser}
              className="bg-slate-50 p-4 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
            >
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Email *
                </label>
                <input
                  type="email"
                  required
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  placeholder="operator1@rfai.local"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  placeholder="S. Patil"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Password (min 8) *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newUserPwd}
                  onChange={(e) => setNewUserPwd(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Role *
                </label>
                <select
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                >
                  {rolesList.length === 0 ? (
                    <option value="Production">Production</option>
                  ) : (
                    rolesList.map((r) => (
                      <option key={r.id} value={r.name}>
                        {r.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <button
                  type="submit"
                  disabled={creatingUser}
                  className="w-full py-2 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                >
                  {creatingUser ? 'Creating...' : '+ New User'}
                </button>
              </div>
            </form>

            {/* Users Table */}
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500 font-semibold">
                    <th className="py-2.5 px-3">Email</th>
                    <th className="py-2.5 px-3">Full Name</th>
                    <th className="py-2.5 px-3">Role</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {usersLoading ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-500 text-xs">
                        Loading users...
                      </td>
                    </tr>
                  ) : (
                    usersList.map((u) => (
                      <tr key={u.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 font-mono text-xs font-semibold text-slate-900">
                          {u.email}
                        </td>
                        <td className="py-2.5 px-3 text-xs font-medium text-slate-800">
                          {u.full_name}
                        </td>
                        <td className="py-2.5 px-3">
                          <select
                            value={u.role}
                            onChange={(e) => handleChangeUserRole(u, e.target.value)}
                            className="px-2 py-1 rounded border border-slate-300 bg-white text-xs font-semibold"
                          >
                            {rolesList.map((r) => (
                              <option key={r.id} value={r.name}>
                                {r.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                              u.is_active
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                : 'bg-rose-100 text-rose-800 border-rose-300'
                            }`}
                          >
                            {u.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            disabled={u.id === user.id && u.is_active}
                            onClick={() => handleToggleUserActive(u)}
                            className={`px-2.5 py-1 rounded text-xs font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                              u.is_active
                                ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                                : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200'
                            }`}
                          >
                            {u.is_active ? 'Deactivate' : 'Activate'}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================= ADD EQUIPMENT MODAL ================= */}
      {showEquipModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowEquipModal(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">Add Equipment Asset</h3>
              <button
                type="button"
                onClick={() => setShowEquipModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {eqError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs font-semibold">
                {eqError}
              </div>
            )}
            <form onSubmit={handleCreateEquipment} className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Code *</label>
                  <input
                    type="text"
                    required
                    value={eqCode}
                    onChange={(e) => setEqCode(e.target.value)}
                    placeholder="PULP-001"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Line Code</label>
                  <input
                    type="text"
                    value={eqLine}
                    onChange={(e) => setEqLine(e.target.value)}
                    placeholder="LINE-A"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Name *</label>
                <input
                  type="text"
                  required
                  value={eqName}
                  onChange={(e) => setEqName(e.target.value)}
                  placeholder="Fruit Pulper 1"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Asset Type *</label>
                  <input
                    type="text"
                    required
                    value={eqType}
                    onChange={(e) => setEqType(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Status</label>
                  <select
                    value={eqStatus}
                    onChange={(e) => setEqStatus(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                  >
                    <option value="OPERATIONAL">OPERATIONAL</option>
                    <option value="MAINTENANCE">MAINTENANCE</option>
                    <option value="OUT_OF_SERVICE">OUT_OF_SERVICE</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Next PM Date</label>
                <input
                  type="date"
                  value={eqNextPm}
                  onChange={(e) => setEqNextPm(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowEquipModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={eqSaving}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                >
                  {eqSaving ? 'Saving...' : 'Add Equipment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= LOG MAINTENANCE MODAL ================= */}
      {showMaintModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowMaintModal(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">Log Maintenance</h3>
              <button
                type="button"
                onClick={() => setShowMaintModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {mError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs font-semibold">
                {mError}
              </div>
            )}
            <form onSubmit={handleCreateMaintenanceLog} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Equipment *</label>
                <select
                  value={effectiveMEquipId}
                  onChange={(e) => setMEquipId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                >
                  {equipmentList.map((eq) => (
                    <option key={eq.id} value={eq.id}>
                      {eq.equipment_code} — {eq.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Type *</label>
                  <select
                    value={mType}
                    onChange={(e) => setMType(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                  >
                    <option value="PREVENTIVE">PREVENTIVE</option>
                    <option value="BREAKDOWN">BREAKDOWN</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Status</label>
                  <select
                    value={mStatus}
                    onChange={(e) => setMStatus(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                  >
                    <option value="OPEN">OPEN</option>
                    <option value="IN_PROGRESS">IN_PROGRESS</option>
                    <option value="COMPLETED">COMPLETED</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Description *</label>
                <input
                  type="text"
                  required
                  value={mDesc}
                  onChange={(e) => setMDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Downtime (m)</label>
                  <input
                    type="number"
                    min="0"
                    value={mDowntime}
                    onChange={(e) => setMDowntime(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Cost (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={mCost}
                    onChange={(e) => setMCost(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Technician</label>
                  <input
                    type="text"
                    value={mPerformedBy}
                    onChange={(e) => setMPerformedBy(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowMaintModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={mSaving}
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold cursor-pointer"
                >
                  {mSaving ? 'Saving...' : 'Save Log'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= LOG CALIBRATION MODAL ================= */}
      {showCalModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowCalModal(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">Log Calibration Record</h3>
              <button
                type="button"
                onClick={() => setShowCalModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {calError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs font-semibold">
                {calError}
              </div>
            )}
            <form onSubmit={handleCreateCalibration} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Equipment *</label>
                <select
                  value={effectiveCalEquipId}
                  onChange={(e) => setCalEquipId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                >
                  {equipmentList.map((eq) => (
                    <option key={eq.id} value={eq.id}>
                      {eq.equipment_code} — {eq.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Parameter *</label>
                <input
                  type="text"
                  required
                  value={calParam}
                  onChange={(e) => setCalParam(e.target.value)}
                  placeholder="Chamber Temp PT-100"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Reference Standard *
                </label>
                <input
                  type="text"
                  required
                  value={calStd}
                  onChange={(e) => setCalStd(e.target.value)}
                  placeholder="NABL Master RTD"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Measured *</label>
                  <input
                    type="text"
                    required
                    value={calMeasured}
                    onChange={(e) => setCalMeasured(e.target.value)}
                    placeholder="50.1 °C"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Tolerance *</label>
                  <input
                    type="text"
                    required
                    value={calTol}
                    onChange={(e) => setCalTol(e.target.value)}
                    placeholder="± 0.5 °C"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Result *</label>
                  <select
                    value={calResult}
                    onChange={(e) => setCalResult(e.target.value)}
                    className="w-full px-2 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                  >
                    <option value="PASS">PASS</option>
                    <option value="FAIL">FAIL</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Next Due</label>
                  <input
                    type="date"
                    value={calNextDue}
                    onChange={(e) => setCalNextDue(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Cert Ref</label>
                  <input
                    type="text"
                    value={calCertRef}
                    onChange={(e) => setCalCertRef(e.target.value)}
                    placeholder="CAL-2026-002"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-xs"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCalModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={calSaving}
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold cursor-pointer"
                >
                  {calSaving ? 'Saving...' : 'Save Calibration'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= RAISE DEVIATION MODAL ================= */}
      {showDevModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowDevModal(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">Raise Quality Deviation</h3>
              <button
                type="button"
                onClick={() => setShowDevModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {devError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs font-semibold">
                {devError}
              </div>
            )}
            <form onSubmit={handleCreateDeviation} className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Source Type *
                  </label>
                  <select
                    value={devSourceType}
                    onChange={(e) => setDevSourceType(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                  >
                    <option value="WORK_ORDER">WORK_ORDER</option>
                    <option value="LOT">LOT</option>
                    <option value="EQUIPMENT">EQUIPMENT</option>
                    <option value="PROCESS_PARAM">PROCESS_PARAM</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Severity *</label>
                  <select
                    value={devSeverity}
                    onChange={(e) => setDevSeverity(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                  >
                    <option value="MINOR">MINOR</option>
                    <option value="MAJOR">MAJOR</option>
                    <option value="CRITICAL">CRITICAL</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Source ID *</label>
                <input
                  type="text"
                  required
                  value={devSourceId}
                  onChange={(e) => setDevSourceId(e.target.value)}
                  placeholder="WO-SD-001-001 or Lot Number"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Description *
                </label>
                <textarea
                  required
                  rows={2}
                  value={devDesc}
                  onChange={(e) => setDevDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Initial Root Cause
                </label>
                <input
                  type="text"
                  value={devRootCause}
                  onChange={(e) => setDevRootCause(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowDevModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={devSaving}
                  className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                >
                  {devSaving ? 'Raising...' : 'Raise Deviation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= ADD CAPA ACTION MODAL ================= */}
      {showCapaModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowCapaModal(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">Add CAPA Action</h3>
              <button
                type="button"
                onClick={() => setShowCapaModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {capaError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs font-semibold">
                {capaError}
              </div>
            )}
            <form onSubmit={handleCreateCapaAction} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Deviation *</label>
                <select
                  value={effectiveCapaDevId}
                  onChange={(e) => setCapaDevId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                >
                  {deviations.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.deviation_code} ({d.severity})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Action Type *
                  </label>
                  <select
                    value={capaType}
                    onChange={(e) => setCapaType(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                  >
                    <option value="CORRECTIVE">CORRECTIVE</option>
                    <option value="PREVENTIVE">PREVENTIVE</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Due Date</label>
                  <input
                    type="date"
                    value={capaDueDate}
                    onChange={(e) => setCapaDueDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Action Description *
                </label>
                <textarea
                  required
                  rows={2}
                  value={capaDesc}
                  onChange={(e) => setCapaDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCapaModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={capaSaving}
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold cursor-pointer"
                >
                  {capaSaving ? 'Saving...' : 'Add CAPA'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
