import React, { useState } from 'react';
import { User, UserRole } from '../types';
import { ShieldCheck, Eye, EyeOff, Lock, User as UserIcon, Mail, AlertCircle, CheckCircle } from 'lucide-react';

interface AuthProps {
  onLogin: (user: User) => void;
}

const Auth: React.FC<AuthProps> = ({ onLogin }) => {
  const [isLogin, setIsLogin] = useState(true);
  const [forgotPass, setForgotPass] = useState(false);
  
  // Fields
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  
  // UI State
  const [showPass, setShowPass] = useState(false);
  const [notification, setNotification] = useState<{type: 'error' | 'success', msg: string} | null>(null);

  // Helper for notification
  const showNotify = (type: 'error' | 'success', msg: string) => {
    setNotification({ type, msg });
    setTimeout(() => setNotification(null), 3000);
  };
  
  // Password Strength Logic
  const getStrength = (pass: string) => {
    let score = 0;
    if (pass.length > 6) score++;
    if (pass.length > 10) score++;
    if (/[A-Z]/.test(pass)) score++;
    if (/[0-9]/.test(pass)) score++;
    if (/[^A-Za-z0-9]/.test(pass)) score++;
    return score;
  };

  const strength = getStrength(password);
  
  const handleAuth = (e: React.FormEvent) => {
    e.preventDefault();
    setNotification(null);

    // 1. Validate Email (Must be @gmail.com)
    const emailRegex = /^[a-zA-Z0-9._%+-]+@gmail\.com$/;
    if (!emailRegex.test(email)) {
        showNotify('error', "Vui lòng sử dụng địa chỉ @gmail.com hợp lệ!");
        return;
    }

    // Forgot Password Flow
    if (forgotPass) {
        showNotify('success', "Mã xác nhận đã gửi về email " + email);
        setTimeout(() => {
            setForgotPass(false);
            setIsLogin(true);
        }, 1500);
        return;
    }

    if (!isLogin) {
        // --- REGISTER FLOW ---
        if (!name.trim()) {
            showNotify('error', "Vui lòng nhập họ và tên!");
            return;
        }
        if (password !== confirmPassword) {
            showNotify('error', "Mật khẩu nhập lại không khớp!");
            return;
        }
        if (strength < 2) {
            showNotify('error', "Mật khẩu quá yếu! Cần ít nhất 7 ký tự.");
            return;
        }
        
        // Check exist
        if (localStorage.getItem(`user_${email}`)) {
            showNotify('error', "Email này đã được đăng ký!");
            return;
        }

        const newUser: User = {
            email,
            name,
            passwordHash: password,
            credits: 500, // Free 500
            role: UserRole.FREE
        };
        localStorage.setItem(`user_${email}`, JSON.stringify(newUser));
        showNotify('success', "Đăng ký thành công! Đang đăng nhập...");
        setTimeout(() => onLogin(newUser), 1000);
    } else {
        // --- LOGIN FLOW ---
        const stored = localStorage.getItem(`user_${email}`);
        if (stored) {
            const user = JSON.parse(stored) as User;
            if (user.passwordHash === password) {
                showNotify('success', "Đăng nhập thành công!");
                setTimeout(() => onLogin(user), 500);
            } else {
                showNotify('error', "Sai mật khẩu hoặc email!");
            }
        } else {
            showNotify('error', "Tài khoản không tồn tại. Vui lòng đăng ký.");
        }
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-vip-50 p-4">
      <div className="bg-white p-8 rounded-2xl shadow-xl w-full max-w-md border border-vip-100 relative overflow-hidden">
        
        {/* Notification Toast inside Card */}
        {notification && (
            <div className={`absolute top-0 left-0 w-full p-3 text-sm font-bold text-center flex items-center justify-center gap-2 animate-in slide-in-from-top duration-300 ${notification.type === 'error' ? 'bg-red-500 text-white' : 'bg-green-500 text-white'}`}>
                {notification.type === 'error' ? <AlertCircle className="w-4 h-4" /> : <CheckCircle className="w-4 h-4" />}
                {notification.msg}
            </div>
        )}

        <div className="text-center mb-8 mt-4">
            <h1 className="text-3xl font-bold text-vip-600 mb-2">ToolKiemLuaVip2025</h1>
            <p className="text-gray-500">{forgotPass ? "Khôi phục mật khẩu" : (isLogin ? "Đăng nhập hệ thống" : "Đăng ký thành viên mới")}</p>
        </div>

        <form onSubmit={handleAuth} className="space-y-4">
            {!isLogin && !forgotPass && (
                <div className="relative">
                    <UserIcon className="absolute left-3 top-3 text-gray-400 w-5 h-5" />
                    <input 
                        type="text" 
                        placeholder="Họ và tên hiển thị"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="w-full pl-10 pr-4 py-3 border border-gray-200 rounded-lg focus:ring-2 focus:ring-vip-400 focus:outline-none"
                    />
                </div>
            )}

            <div className="relative">
                <Mail className="absolute left-3 top-3 text-gray-400 w-5 h-5" />
                <input 
                    type="email" 
                    placeholder="Email (@gmail.com)"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full pl-10 pr-4 py-3 border border-gray-200 rounded-lg focus:ring-2 focus:ring-vip-400 focus:outline-none"
                    required
                />
            </div>

            {!forgotPass && (
                <div className="relative">
                    <Lock className="absolute left-3 top-3 text-gray-400 w-5 h-5" />
                    <input 
                        type={showPass ? "text" : "password"} 
                        placeholder="Mật khẩu"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full pl-10 pr-12 py-3 border border-gray-200 rounded-lg focus:ring-2 focus:ring-vip-400 focus:outline-none"
                        required
                    />
                    <button type="button" onClick={() => setShowPass(!showPass)} className="absolute right-3 top-3 text-gray-400 hover:text-vip-600">
                        {showPass ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </button>
                </div>
            )}

            {!isLogin && !forgotPass && (
                <>
                <div className="relative">
                    <ShieldCheck className="absolute left-3 top-3 text-gray-400 w-5 h-5" />
                    <input 
                        type="password" 
                        placeholder="Nhập lại mật khẩu"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="w-full pl-10 pr-4 py-3 border border-gray-200 rounded-lg focus:ring-2 focus:ring-vip-400 focus:outline-none"
                        required
                    />
                </div>
                {/* Strength Meter */}
                <div className="flex gap-1 h-1.5 mt-2">
                    {[1, 2, 3, 4, 5].map((lvl) => (
                        <div key={lvl} className={`flex-1 rounded-full ${strength >= lvl ? (strength > 3 ? 'bg-green-500' : 'bg-yellow-400') : 'bg-gray-200'}`}></div>
                    ))}
                </div>
                <p className="text-xs text-right text-gray-400 mt-1">
                    {strength < 2 ? 'Yếu' : strength < 4 ? 'Khá' : 'Rất mạnh'}
                </p>
                </>
            )}

            <button type="submit" className="w-full bg-gradient-to-r from-vip-500 to-vip-700 text-white font-bold py-3 rounded-lg shadow-lg shadow-vip-500/30 hover:shadow-xl transition-all active:scale-95">
                {forgotPass ? "Lấy lại mật khẩu" : (isLogin ? "Đăng Nhập" : "Đăng Ký")}
            </button>
        </form>

        <div className="mt-6 flex justify-between text-sm">
            {!forgotPass && (
                <button onClick={() => { setIsLogin(!isLogin); setNotification(null); }} className="text-vip-600 hover:underline">
                    {isLogin ? "Chưa có tài khoản?" : "Đã có tài khoản?"}
                </button>
            )}
            <button onClick={() => { setForgotPass(!forgotPass); setIsLogin(true); setNotification(null); }} className="text-gray-500 hover:text-vip-600">
                {forgotPass ? "Quay lại đăng nhập" : "Quên mật khẩu?"}
            </button>
        </div>
      </div>
    </div>
  );
};

export default Auth;