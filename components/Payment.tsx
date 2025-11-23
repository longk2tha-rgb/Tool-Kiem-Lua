import React, { useState } from 'react';
import { PaymentPackage, User } from '../types';
import { validateBill } from '../services/geminiService';
import { CreditCard, CheckCircle2, AlertTriangle, Upload, ChevronLeft, ShieldCheck, Copy } from 'lucide-react';

const PACKAGES: PaymentPackage[] = [
  { id: 1, amount: 10000, credits: 1000, label: "Gói Cơ Bản (10k)" },
  { id: 2, amount: 20000, credits: 2100, label: "Gói Tiêu Chuẩn (20k)" },
  { id: 3, amount: 50000, credits: 'UNLIMITED', label: "Gói VIP (50k - 3 Ngày)", durationDays: 3 },
];

interface PaymentProps {
  user: User;
  onSuccess: (creditsToAdd: number | 'UNLIMITED', durationDays?: number) => void;
  onBack: () => void;
  showNotify: (type: 'error' | 'success', msg: string) => void;
}

// Helper to remove Vietnamese tones and special characters
const removeVietnameseTones = (str: string) => {
    str = str.replace(/à|á|ạ|ả|ã|â|ầ|ấ|ậ|ẩ|ẫ|ă|ằ|ắ|ặ|ẳ|ẵ/g,"a"); 
    str = str.replace(/è|é|ẹ|ẻ|ẽ|ê|ề|ế|ệ|ể|ễ/g,"e"); 
    str = str.replace(/ì|í|ị|ỉ|ĩ/g,"i"); 
    str = str.replace(/ò|ó|ọ|ỏ|õ|ô|ồ|ố|ộ|ổ|ỗ|ơ|ờ|ớ|ợ|ở|ỡ/g,"o"); 
    str = str.replace(/ù|ú|ụ|ủ|ũ|ư|ừ|ứ|ự|ử|ữ/g,"u"); 
    str = str.replace(/ỳ|ý|ỵ|ỷ|ỹ/g,"y"); 
    str = str.replace(/đ/g,"d");
    str = str.replace(/À|Á|Ạ|Ả|Ã|Â|Ầ|Ấ|Ậ|Ẩ|Ẫ|Ă|Ằ|Ắ|Ặ|Ẳ|Ẵ/g, "A"); 
    str = str.replace(/È|É|Ẹ|Ẻ|Ẽ|Ê|Ề|Ế|Ệ|Ể|Ễ/g, "E"); 
    str = str.replace(/Ì|Í|Ị|Ỉ|Ĩ/g, "I"); 
    str = str.replace(/Ò|Ó|Ọ|Ỏ|Õ|Ô|Ồ|Ố|Ộ|Ổ|Ỗ|Ơ|Ờ|Ớ|Ợ|Ở|Ỡ/g, "O"); 
    str = str.replace(/Ù|Ú|Ụ|Ủ|Ũ|Ư|Ừ|Ứ|Ự|Ử|Ữ/g, "U"); 
    str = str.replace(/Ỳ|Ý|Ỵ|Ỷ|Ỹ/g, "Y"); 
    str = str.replace(/Đ/g, "D");
    // Some system encode vietnamese combining accent as individual utf-8 characters
    str = str.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return str;
}

const Payment: React.FC<PaymentProps> = ({ user, onSuccess, onBack, showNotify }) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [selectedPkg, setSelectedPkg] = useState<PaymentPackage | null>(null);
  const [billImage, setBillImage] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // New format: MUATINDUNG + AMOUNT + NAME (No Spaces, No Accents, Uppercase)
  // Example: MUATINDUNG20000MAVANLONG
  const generateTransferContent = () => {
    if (!selectedPkg) return '';
    const cleanName = removeVietnameseTones(user.name).replace(/\s+/g, '').toUpperCase();
    return `MUATINDUNG${selectedPkg.amount}${cleanName}`;
  };

  const transferContent = generateTransferContent();

  const handleCopyContent = () => {
    navigator.clipboard.writeText(transferContent);
    showNotify('success', 'Đã sao chép nội dung chuyển khoản!');
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setBillImage(reader.result as string);
        setErrorMsg(null);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleVerify = async () => {
    if (!billImage || !selectedPkg) return;

    setIsVerifying(true);
    setErrorMsg(null);

    // Clean base64
    const base64 = billImage.split(',')[1];
    
    try {
        const result = await validateBill(base64, selectedPkg.amount, transferContent);
        
        if (result.valid) {
            onSuccess(selectedPkg.credits, selectedPkg.durationDays);
        } else {
            setErrorMsg(result.reason || "Bill không hợp lệ.");
            showNotify('error', "Bill không hợp lệ: " + (result.reason || "Vui lòng kiểm tra lại"));
        }
    } catch (e) {
        setErrorMsg("Lỗi xác thực hệ thống. Vui lòng thử lại sau.");
        showNotify('error', "Lỗi kết nối đến server AI.");
    } finally {
        setIsVerifying(false);
    }
  };

  // STEP 1: Select Package
  if (step === 1) {
    return (
      <div className="space-y-6 animate-in fade-in duration-500">
        <div className="flex items-center gap-2 mb-4">
            <button onClick={onBack} className="p-2 hover:bg-gray-100 rounded-full"><ChevronLeft /></button>
            <h2 className="text-2xl font-bold text-gray-800">Mua Tín Dụng</h2>
        </div>
        
        <div className="grid gap-4 md:grid-cols-3">
            {PACKAGES.map(pkg => (
                <div key={pkg.id} className="border border-gray-200 rounded-xl p-6 hover:shadow-lg hover:border-vip-400 transition-all cursor-pointer bg-white group" onClick={() => {
                    setSelectedPkg(pkg);
                    setStep(2);
                }}>
                    <div className="text-center">
                        <h3 className="text-lg font-bold text-gray-700 group-hover:text-vip-600">{pkg.label}</h3>
                        <div className="text-3xl font-extrabold text-vip-600 my-4">
                            {pkg.amount.toLocaleString()}đ
                        </div>
                        <div className="text-sm text-gray-500 bg-gray-50 rounded py-1 px-2 inline-block">
                            {pkg.credits === 'UNLIMITED' ? 'Không giới hạn 3 ngày' : `${pkg.credits} lượt quét`}
                        </div>
                    </div>
                </div>
            ))}
        </div>
      </div>
    );
  }

  // STEP 2: Transfer & Upload
  return (
    <div className="max-w-xl mx-auto bg-white p-6 rounded-xl shadow-sm border border-gray-200 animate-in slide-in-from-right duration-300">
        <button onClick={() => setStep(1)} className="flex items-center text-gray-500 mb-4 hover:text-vip-600">
            <ChevronLeft className="w-4 h-4" /> Quay lại chọn gói
        </button>

        <h3 className="text-xl font-bold text-gray-800 mb-6 flex items-center gap-2">
            <CreditCard className="text-vip-500" /> Thông tin chuyển khoản
        </h3>

        <div className="bg-vip-50 p-4 rounded-lg border border-vip-200 mb-6 space-y-2">
            <p><strong>Ngân hàng:</strong> VietinBank</p>
            <p><strong>Số tài khoản:</strong> <span className="font-mono font-bold text-lg text-vip-700">1103882289985</span></p>
            <p><strong>Chủ tài khoản:</strong> MA VAN LONG</p>
            <p><strong>Số tiền:</strong> <span className="text-red-500 font-bold">{selectedPkg?.amount.toLocaleString()} VND</span></p>
            <div className="mt-4 pt-4 border-t border-vip-200">
                <p className="text-sm text-gray-600 mb-1">Nội dung chuyển khoản (Bắt buộc):</p>
                <div className="flex items-center gap-2">
                    <div className="flex-1 bg-white p-3 rounded border border-gray-300 font-mono text-center font-bold select-all cursor-text text-vip-800 break-words tracking-widest">
                        {transferContent}
                    </div>
                    <button onClick={handleCopyContent} className="p-3 bg-white border border-gray-300 rounded hover:bg-gray-100 text-gray-600" title="Sao chép">
                        <Copy className="w-5 h-5"/>
                    </button>
                </div>
                <p className="text-xs text-gray-400 mt-1 text-center">Nội dung viết liền không dấu, không khoảng cách</p>
            </div>
        </div>

        <div className="space-y-4">
            <h4 className="font-semibold text-gray-700">Xác nhận thanh toán</h4>
            <p className="text-sm text-gray-500">Vui lòng tải lên ảnh chụp màn hình giao dịch thành công. AI sẽ tự động kiểm tra.</p>
            
            <div className="border-2 border-dashed border-gray-300 rounded-lg p-6 text-center hover:bg-gray-50 transition-colors relative group">
                <input type="file" accept="image/*" onChange={handleFileSelect} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" />
                {billImage ? (
                    <div className="relative">
                         <img src={billImage} alt="Bill" className="max-h-48 mx-auto rounded shadow-sm" />
                         <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white font-bold transition-opacity rounded">
                            Chọn ảnh khác
                         </div>
                    </div>
                ) : (
                    <div className="flex flex-col items-center text-gray-400">
                        <Upload className="w-10 h-10 mb-2 group-hover:text-vip-500 transition-colors" />
                        <span>Nhấn để tải ảnh bill lên</span>
                    </div>
                )}
            </div>

            {errorMsg && (
                <div className="bg-red-50 text-red-600 p-3 rounded flex items-start gap-2 text-sm">
                    <AlertTriangle className="w-5 h-5 shrink-0" />
                    {errorMsg}
                </div>
            )}

            <button 
                onClick={handleVerify}
                disabled={!billImage || isVerifying}
                className="w-full bg-vip-600 text-white py-3 rounded-lg font-bold hover:bg-vip-700 disabled:opacity-50 flex justify-center items-center gap-2 shadow-lg shadow-vip-500/20"
            >
                {isVerifying ? (
                    <span className="animate-spin rounded-full h-5 w-5 border-2 border-white border-t-transparent"></span>
                ) : (
                    <><ShieldCheck className="w-5 h-5" /> Xác Nhận Đã Chuyển Khoản</>
                )}
            </button>
        </div>
    </div>
  );
};

export default Payment;