import React, { useState, useEffect } from 'react';
import { User, UserRole, HistoryItem, ExtractResult } from './types';
import Auth from './components/Auth';
import Scanner from './components/Scanner';
import Payment from './components/Payment';
import { checkApiKey } from './services/geminiService';
import { sendToGoogleSheet, TARGET_SHEET_URL, fixScriptUrl } from './services/googleSheetService';
import { exportToExcel, importFromExcel } from './services/excelService';
import { 
    LayoutDashboard, Camera, FileSpreadsheet, Settings, LogOut, History, 
    CreditCard, CheckSquare, Trash2, Key, Download, Upload, ExternalLink, Sheet, FileText,
    CheckCircle, AlertCircle, X, Bell
} from 'lucide-react';

// --- Toast Notification Component ---
interface ToastProps {
    type: 'success' | 'error' | 'info';
    message: string;
    onClose: () => void;
}

const Toast: React.FC<ToastProps> = ({ type, message, onClose }) => {
    useEffect(() => {
        const timer = setTimeout(onClose, 4000);
        return () => clearTimeout(timer);
    }, [onClose]);

    const colors = {
        success: 'bg-green-500 border-green-600',
        error: 'bg-red-500 border-red-600',
        info: 'bg-blue-500 border-blue-600'
    };
    const icons = {
        success: <CheckCircle className="w-5 h-5" />,
        error: <AlertCircle className="w-5 h-5" />,
        info: <Bell className="w-5 h-5" />
    };

    return (
        <div className={`fixed top-4 right-4 z-50 flex items-center gap-3 px-4 py-3 rounded-lg text-white shadow-xl border-b-4 animate-in slide-in-from-right duration-300 ${colors[type]}`}>
            {icons[type]}
            <p className="font-medium text-sm">{message}</p>
            <button onClick={onClose} className="ml-2 opacity-70 hover:opacity-100"><X className="w-4 h-4" /></button>
        </div>
    );
};

// --- Main App Component ---
const App: React.FC = () => {
  const [user, setUser] = useState<User | null>(null);
  const [view, setView] = useState<'DASHBOARD' | 'SCAN_SHEET' | 'SCAN_EXCEL' | 'PAYMENT' | 'HISTORY' | 'SETTINGS'>('DASHBOARD');
  const [scanData, setScanData] = useState<ExtractResult[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [apiKey, setApiKey] = useState<string>('');
  
  // Notification State
  const [toast, setToast] = useState<{type: 'success'|'error'|'info', message: string} | null>(null);
  
  // Google Sheet Sync Config
  const [sheetWebhookUrl, setSheetWebhookUrl] = useState<string>('');

  // Helper to show toast
  const showToast = (type: 'success' | 'error' | 'info', message: string) => {
      setToast({ type, message });
  };

  // Load initial data
  useEffect(() => {
    const savedKey = localStorage.getItem('GEMINI_API_KEY');
    if (savedKey) setApiKey(savedKey);
    
    const savedWebhook = localStorage.getItem('SHEET_WEBHOOK_URL');
    if (savedWebhook) setSheetWebhookUrl(savedWebhook);
  }, []);

  const handleLogin = (u: User) => {
    setUser(u);
    const savedHist = localStorage.getItem(`history_${u.email}`);
    if (savedHist) setHistory(JSON.parse(savedHist));
  };

  const handleLogout = () => {
    setUser(null);
    setView('DASHBOARD');
    showToast('info', 'Đã đăng xuất thành công');
  };

  const saveHistory = (item: HistoryItem) => {
    const newHist = [item, ...history];
    setHistory(newHist);
    if (user) {
        localStorage.setItem(`history_${user.email}`, JSON.stringify(newHist));
    }
  };

  const deductCredit = () => {
    if (!user) return false;
    
    // Check Unlimited
    if (user.role === UserRole.UNLIMITED && user.unlimitedExpiry && Date.now() < user.unlimitedExpiry) {
        return true;
    }

    if (user.credits > 0) {
        const updatedUser = { ...user, credits: user.credits - 1 };
        setUser(updatedUser);
        localStorage.setItem(`user_${user.email}`, JSON.stringify(updatedUser));
        return true;
    }
    return false;
  };

  const handleScanComplete = async (data: ExtractResult) => {
    if (!deductCredit()) {
        showToast('error', "Bạn đã hết lượt quét! Vui lòng nạp thêm.");
        setView('PAYMENT');
        return;
    }
    
    let details = `Số: ${data.docNumber}`;
    let status: 'SUCCESS' | 'FAILED' = 'SUCCESS';

    // FEATURE 1: Scan to Google Sheet
    if (view === 'SCAN_SHEET') {
        if (!sheetWebhookUrl) {
            showToast('error', "Chưa cấu hình Google Script Webhook!");
            setView('SETTINGS');
            return;
        }

        try {
            await sendToGoogleSheet(sheetWebhookUrl, data);
            details += ` | Đã gửi Sheet`;
            showToast('success', `Đã gửi văn bản số ${data.docNumber} lên Sheet!`);
            // Do NOT add to local Excel buffer
        } catch (e) {
            status = 'FAILED';
            details += ` | Gửi Sheet Thất Bại`;
            showToast('error', "Lỗi khi gửi lên Google Sheet. Kiểm tra lại kết nối.");
            console.error(e);
        }
    } 
    // FEATURE 2: Scan to Excel (Local)
    else if (view === 'SCAN_EXCEL') {
        setScanData(prev => [data, ...prev]);
        details += ` | Lưu Excel cục bộ`;
        showToast('success', `Đã lưu văn bản: ${data.docNumber}`);
    }

    saveHistory({
        id: Date.now().toString(),
        timestamp: Date.now(),
        type: 'SCAN_CAMERA',
        status: status,
        details: details
    });
  };

  const handlePaymentSuccess = (credits: number | 'UNLIMITED', durationDays?: number) => {
    if (!user) return;
    
    let updatedUser = { ...user };
    
    if (credits === 'UNLIMITED' && durationDays) {
        updatedUser.role = UserRole.UNLIMITED;
        updatedUser.unlimitedExpiry = Date.now() + (durationDays * 24 * 60 * 60 * 1000);
    } else if (typeof credits === 'number') {
        updatedUser.credits += credits;
        if (updatedUser.role === UserRole.UNLIMITED && updatedUser.unlimitedExpiry && Date.now() > updatedUser.unlimitedExpiry) {
            updatedUser.role = UserRole.PAID;
        }
    }
    
    setUser(updatedUser);
    localStorage.setItem(`user_${user.email}`, JSON.stringify(updatedUser));
    
    const msg = `Nạp thành công ${credits === 'UNLIMITED' ? 'Gói VIP' : credits + ' tín dụng'}`;
    saveHistory({
        id: Date.now().toString(),
        timestamp: Date.now(),
        type: 'PAYMENT',
        status: 'SUCCESS',
        details: msg
    });

    showToast('success', msg);
    setView('DASHBOARD');
  };

  const handleClearHistory = () => {
    if(confirm("Bạn có chắc muốn xóa toàn bộ nhật ký?")) {
        setHistory([]);
        if(user) localStorage.removeItem(`history_${user.email}`);
        showToast('info', 'Đã xóa nhật ký');
    }
  };
  
  const handleClearData = () => {
    if(confirm("Bạn có chắc muốn xóa toàn bộ dữ liệu Excel đã quét?")) {
        setScanData([]);
        showToast('info', 'Đã xóa dữ liệu bảng Excel');
    }
  };

  const handleSaveSettings = (key: string, webhook: string) => {
     checkApiKey(key).then(result => {
         if (result.valid || !key) {
             setApiKey(key);
             localStorage.setItem('GEMINI_API_KEY', key);
             
             // Auto fix dev URL if user pasted it
             const fixedUrl = fixScriptUrl(webhook);
             setSheetWebhookUrl(fixedUrl);
             localStorage.setItem('SHEET_WEBHOOK_URL', fixedUrl);

             if (result.isQuotaError) {
                 showToast('info', "Key đúng nhưng đang hết lượt (Quota). Đã lưu và sẽ thử lại khi quét.");
             } else {
                 showToast('success', "Đã lưu cài đặt thành công!");
             }
         } else {
             showToast('error', "API Key không hợp lệ! Vui lòng kiểm tra lại.");
         }
     });
  };

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      try {
          const importedData = await importFromExcel(file);
          if (importedData.length > 0) {
              setScanData(prev => [...prev, ...importedData]);
              showToast('success', `Đã nhập ${importedData.length} dòng từ Excel!`);
          } else {
              showToast('error', "File Excel không có dữ liệu hoặc sai định dạng.");
          }
      } catch (err) {
          showToast('error', "Lỗi đọc file Excel.");
      }
  };

  const handleExportExcel = () => {
      if (scanData.length === 0) {
          showToast('error', "Chưa có dữ liệu để xuất!");
          return;
      }
      exportToExcel(scanData, `KiemLuaVIP_${new Date().toISOString().slice(0,10)}.xlsx`);
      showToast('success', "Đã tải xuống file Excel");
  };

  // --- RENDER ---

  if (!user) {
    return <Auth onLogin={handleLogin} />;
  }

  return (
    <div className="flex min-h-screen bg-gray-50">
      
      {/* Toast Overlay */}
      {toast && (
          <Toast type={toast.type} message={toast.message} onClose={() => setToast(null)} />
      )}

      {/* Sidebar */}
      <aside className="w-64 bg-white border-r border-gray-200 hidden md:flex flex-col fixed h-full z-20">
        <div className="p-6 border-b border-gray-100">
            <h1 className="text-2xl font-bold text-vip-600">ToolKiemLua<span className="text-vip-800">VIP</span></h1>
            <p className="text-xs text-gray-400 mt-1">Version 2025.2.1 (Pro)</p>
        </div>
        
        <nav className="flex-1 p-4 space-y-2">
            <button onClick={() => setView('DASHBOARD')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg font-medium transition-colors ${view === 'DASHBOARD' ? 'bg-vip-50 text-vip-700 border-l-4 border-vip-500' : 'text-gray-600 hover:bg-gray-50'}`}>
                <LayoutDashboard className="w-5 h-5" /> Tổng Quan
            </button>
            
            <div className="pt-4 pb-2 text-xs font-semibold text-gray-400 uppercase tracking-wider px-4">Tính Năng Quét</div>
            
            <button onClick={() => setView('SCAN_SHEET')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg font-medium transition-colors ${view === 'SCAN_SHEET' ? 'bg-vip-50 text-vip-700 border-l-4 border-vip-500' : 'text-gray-600 hover:bg-gray-50'}`}>
                <Sheet className="w-5 h-5" /> Quét vào Sheet
            </button>
            <button onClick={() => setView('SCAN_EXCEL')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg font-medium transition-colors ${view === 'SCAN_EXCEL' ? 'bg-vip-50 text-vip-700 border-l-4 border-vip-500' : 'text-gray-600 hover:bg-gray-50'}`}>
                <FileText className="w-5 h-5" /> Quét vào Excel
            </button>

            <div className="pt-4 pb-2 text-xs font-semibold text-gray-400 uppercase tracking-wider px-4">Hệ Thống</div>

            <button onClick={() => setView('PAYMENT')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg font-medium transition-colors ${view === 'PAYMENT' ? 'bg-vip-50 text-vip-700 border-l-4 border-vip-500' : 'text-gray-600 hover:bg-gray-50'}`}>
                <CreditCard className="w-5 h-5" /> Mua Tín Dụng
            </button>
            <button onClick={() => setView('HISTORY')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg font-medium transition-colors ${view === 'HISTORY' ? 'bg-vip-50 text-vip-700 border-l-4 border-vip-500' : 'text-gray-600 hover:bg-gray-50'}`}>
                <History className="w-5 h-5" /> Nhật Ký
            </button>
            <button onClick={() => setView('SETTINGS')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg font-medium transition-colors ${view === 'SETTINGS' ? 'bg-vip-50 text-vip-700 border-l-4 border-vip-500' : 'text-gray-600 hover:bg-gray-50'}`}>
                <Settings className="w-5 h-5" /> Cài Đặt
            </button>
        </nav>

        <div className="p-4 border-t border-gray-100">
            <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 rounded-full bg-vip-100 flex items-center justify-center text-vip-700 font-bold shrink-0">
                    {user.name.charAt(0).toUpperCase()}
                </div>
                <div className="overflow-hidden">
                    <p className="text-sm font-bold text-gray-800 truncate" title={user.name}>{user.name}</p>
                    <p className="text-xs text-gray-500 truncate" title={user.email}>{user.email}</p>
                    <p className="text-xs text-green-600 font-semibold mt-1">
                        {user.role === UserRole.UNLIMITED 
                         ? 'VIP (Không giới hạn)' 
                         : `${user.credits} Lượt quét`}
                    </p>
                </div>
            </div>
            <button onClick={handleLogout} className="w-full flex items-center justify-center gap-2 text-gray-500 hover:text-red-500 py-2">
                <LogOut className="w-4 h-4" /> Đăng xuất
            </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 md:ml-64 p-4 md:p-8">
        
        {/* Mobile Header */}
        <div className="md:hidden flex justify-between items-center mb-6">
            <h1 className="text-xl font-bold text-vip-600">ToolKiemLuaVip</h1>
            <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-gray-700">{user.name}</span>
                <button onClick={() => setView('PAYMENT')} className="bg-vip-500 text-white px-3 py-1 rounded-full text-sm">
                    {user.credits} Cr
                </button>
            </div>
        </div>

        {view === 'DASHBOARD' && (
            <div className="space-y-6 animate-in fade-in duration-500">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div className="bg-gradient-to-br from-vip-400 to-vip-600 text-white rounded-2xl p-6 shadow-lg shadow-vip-500/20">
                        <h3 className="text-lg font-medium opacity-90">Số dư tín dụng</h3>
                        <div className="text-4xl font-bold mt-2">
                            {user.role === 'UNLIMITED' ? '∞ VIP' : user.credits}
                        </div>
                        <p className="text-sm mt-4 opacity-75">Hạn mức: {user.role === 'FREE' ? 'Miễn phí' : 'Cao cấp'}</p>
                    </div>
                    <div 
                        onClick={() => setView('SCAN_SHEET')}
                        className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100 cursor-pointer hover:border-vip-300 transition-all group"
                    >
                        <div className="w-12 h-12 bg-green-50 text-green-600 rounded-lg flex items-center justify-center mb-4 group-hover:bg-green-100">
                            <Sheet />
                        </div>
                        <h3 className="text-xl font-bold text-gray-800">Quét vào Sheet</h3>
                        <p className="text-gray-500 text-sm mt-2">Gửi dữ liệu trực tiếp lên Google Sheet online.</p>
                    </div>
                    <div 
                        onClick={() => setView('SCAN_EXCEL')}
                        className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100 cursor-pointer hover:border-vip-300 transition-all group"
                    >
                        <div className="w-12 h-12 bg-blue-50 text-blue-600 rounded-lg flex items-center justify-center mb-4 group-hover:bg-blue-100">
                            <FileText />
                        </div>
                        <h3 className="text-xl font-bold text-gray-800">Quét vào Excel</h3>
                        <p className="text-gray-500 text-sm mt-2">Lưu dữ liệu cục bộ và xuất file Excel.</p>
                    </div>
                </div>

                {/* Recent Data Table */}
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                    <div className="p-6 border-b border-gray-100 flex justify-between items-center">
                        <div className="flex items-center gap-2">
                            <h3 className="font-bold text-gray-800">Dữ liệu làm việc (Excel)</h3>
                            <span className="bg-gray-100 text-gray-600 text-xs px-2 py-1 rounded-full">{scanData.length} dòng</span>
                        </div>
                        <div className="flex gap-2">
                             <label className="flex items-center gap-1 cursor-pointer text-blue-600 text-sm hover:bg-blue-50 px-3 py-1 rounded transition-colors">
                                <Upload className="w-4 h-4" /> Nhập Excel
                                <input type="file" accept=".xlsx, .xls" className="hidden" onChange={handleExcelUpload} />
                             </label>
                            <button 
                                onClick={handleExportExcel}
                                className="flex items-center gap-1 text-green-600 text-sm hover:bg-green-50 px-3 py-1 rounded transition-colors"
                            >
                                <Download className="w-4 h-4" /> Xuất Excel
                            </button>
                            {scanData.length > 0 && (
                                <button 
                                    onClick={handleClearData}
                                    className="flex items-center gap-1 text-red-600 text-sm hover:bg-red-50 px-3 py-1 rounded transition-colors ml-2"
                                >
                                    <Trash2 className="w-4 h-4" /> Xóa dữ liệu
                                </button>
                            )}
                        </div>
                    </div>
                    <div className="overflow-x-auto custom-scrollbar max-h-[500px]">
                        <table className="w-full text-left text-sm">
                            <thead className="bg-gray-50 text-gray-600 uppercase tracking-wider sticky top-0 bg-gray-50">
                                <tr>
                                    <th className="px-6 py-3 font-medium">Số ký hiệu</th>
                                    <th className="px-6 py-3 font-medium">Ngày ban hành</th>
                                    <th className="px-6 py-3 font-medium">Trích yếu nội dung</th>
                                    <th className="px-6 py-3 font-medium">Tờ số</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {scanData.length === 0 ? (
                                    <tr>
                                        <td colSpan={4} className="px-6 py-8 text-center text-gray-400">
                                            Chưa có dữ liệu làm việc. <br/>
                                            Chọn "Quét vào Excel" để bắt đầu.
                                        </td>
                                    </tr>
                                ) : (
                                    scanData.map((row, idx) => (
                                        <tr key={idx} className="hover:bg-gray-50">
                                            <td className="px-6 py-4 font-medium text-gray-900">{row.docNumber}</td>
                                            <td className="px-6 py-4 text-gray-600">{row.date}</td>
                                            <td className="px-6 py-4 text-gray-600 max-w-xs truncate" title={row.title}>{row.title}</td>
                                            <td className="px-6 py-4 text-gray-600">{row.pageNumber}</td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        )}

        {(view === 'SCAN_SHEET' || view === 'SCAN_EXCEL') && (
            <div className="space-y-6 animate-in fade-in duration-500">
                <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                        <button onClick={() => setView('DASHBOARD')} className="p-2 hover:bg-gray-100 rounded-full"><CheckSquare className="w-5 h-5" /></button>
                        <div>
                            <h2 className="text-2xl font-bold text-gray-800">
                                {view === 'SCAN_SHEET' ? 'Quét vào Google Sheet' : 'Quét vào Excel'}
                            </h2>
                            <p className="text-sm text-gray-500">
                                {view === 'SCAN_SHEET' 
                                    ? 'Dữ liệu sẽ được gửi trực tiếp lên Sheet (Cần cấu hình Webhook)' 
                                    : 'Dữ liệu sẽ được lưu vào bảng làm việc cục bộ để xuất Excel'
                                }
                            </p>
                        </div>
                    </div>
                </div>
                
                {view === 'SCAN_SHEET' && !sheetWebhookUrl && (
                    <div className="bg-red-50 text-red-600 p-4 rounded-lg flex items-center justify-between border border-red-100">
                        <span className="flex items-center gap-2"><AlertCircle className="w-5 h-5" /> Chưa cấu hình Google Sheet Webhook!</span>
                        <button onClick={() => setView('SETTINGS')} className="underline font-bold hover:text-red-800">Đi tới Cài Đặt</button>
                    </div>
                )}

                <Scanner 
                    mode={'CAMERA'} 
                    onScanComplete={handleScanComplete}
                />
            </div>
        )}

        {view === 'PAYMENT' && (
            <Payment user={user} onSuccess={handlePaymentSuccess} onBack={() => setView('DASHBOARD')} showNotify={showToast} />
        )}

        {view === 'HISTORY' && (
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 animate-in fade-in duration-500">
                 <div className="p-6 border-b border-gray-100 flex justify-between items-center">
                    <h3 className="font-bold text-gray-800 text-lg">Nhật ký hoạt động</h3>
                    <button onClick={handleClearHistory} className="flex items-center gap-1 text-red-500 text-sm hover:bg-red-50 px-3 py-1 rounded">
                        <Trash2 className="w-4 h-4" /> Xóa nhật ký
                    </button>
                </div>
                <div className="p-6">
                    {history.length === 0 ? (
                        <div className="text-center text-gray-400 py-10">Trống</div>
                    ) : (
                        <div className="space-y-4">
                            {history.map(item => (
                                <div key={item.id} className="flex items-start gap-4 p-4 rounded-lg bg-gray-50 border border-gray-100 hover:shadow-sm transition-shadow">
                                    <div className={`mt-1 w-2 h-2 rounded-full shrink-0 ${item.status === 'SUCCESS' ? 'bg-green-500' : 'bg-red-500'}`} />
                                    <div className="flex-1">
                                        <div className="flex justify-between flex-wrap gap-2">
                                            <span className="font-semibold text-gray-700">
                                                {item.type === 'PAYMENT' ? 'Thanh toán' : 'Quét tài liệu'}
                                            </span>
                                            <span className="text-xs text-gray-400">
                                                {new Date(item.timestamp).toLocaleString()}
                                            </span>
                                        </div>
                                        <p className="text-sm text-gray-600 mt-1 break-words">{item.details}</p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        )}

        {view === 'SETTINGS' && (
             <div className="max-w-2xl mx-auto bg-white rounded-xl shadow-sm border border-gray-200 p-6 animate-in fade-in duration-500">
                <h3 className="text-xl font-bold text-gray-800 mb-6 flex items-center gap-2">
                    <Settings className="w-5 h-5 text-gray-500" /> Cài Đặt Hệ Thống
                </h3>
                
                <div className="space-y-6">
                    {/* Gemini Key */}
                    <div>
                        <span className="text-gray-700 font-bold mb-2 block flex items-center gap-2"><Key className="w-4 h-4"/> Gemini API Key</span>
                        <input 
                            type="password" 
                            className="w-full px-4 py-3 border border-gray-200 rounded-lg focus:ring-2 focus:ring-vip-400 focus:outline-none"
                            placeholder="Dán API Key..."
                            value={apiKey}
                            onChange={(e) => setApiKey(e.target.value)}
                        />
                    </div>

                    {/* Google Sheet Integration */}
                    <div className="bg-green-50 p-4 rounded-xl border border-green-100">
                        <h4 className="font-bold text-green-800 mb-2 flex items-center gap-2">
                             <Sheet className="w-4 h-4" /> Cấu hình Google Sheet
                        </h4>
                        <div className="space-y-3">
                            <div className="flex items-center justify-between text-sm">
                                <span>Sheet Đích:</span>
                                <a href={TARGET_SHEET_URL} target="_blank" rel="noreferrer" className="text-vip-600 flex items-center gap-1 hover:underline">
                                    Mở Sheet <ExternalLink className="w-3 h-3" />
                                </a>
                            </div>
                            
                            <div>
                                <label className="text-sm text-gray-600 block mb-1">Web App URL (Từ Apps Script):</label>
                                <input 
                                    type="text" 
                                    className="w-full px-3 py-2 border border-gray-200 rounded bg-white text-sm focus:outline-none focus:border-green-400"
                                    placeholder="https://script.google.com/macros/s/.../exec"
                                    value={sheetWebhookUrl}
                                    onChange={(e) => setSheetWebhookUrl(e.target.value)}
                                />
                                <p className="text-xs text-gray-500 mt-1">
                                    Lưu ý: URL phải kết thúc bằng <strong>/exec</strong> (không phải /dev).
                                </p>
                            </div>

                            <p className="text-xs text-gray-500 mt-2 italic border-t border-green-200 pt-2">
                                * Cấu hình này chỉ áp dụng cho tính năng "Quét vào Sheet". Tính năng "Quét vào Excel" hoạt động độc lập không cần link này.
                            </p>
                        </div>
                    </div>

                    <button 
                        onClick={() => handleSaveSettings(apiKey, sheetWebhookUrl)}
                        className="w-full bg-vip-600 text-white py-3 rounded-lg font-bold hover:bg-vip-700 shadow-lg shadow-vip-500/20"
                    >
                        Lưu Cài Đặt
                    </button>
                </div>
             </div>
        )}

      </main>
    </div>
  );
};

export default App;