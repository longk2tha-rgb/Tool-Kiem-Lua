import React, { useRef, useState, useEffect } from 'react';
import { Mic, Play, Pause, Square, Loader2, Upload, Zap, ScanEye } from 'lucide-react';
import { extractDocumentData } from '../services/geminiService';
import { ExtractResult } from '../types';

interface ScannerProps {
  onScanComplete: (data: ExtractResult) => void;
  mode: 'CAMERA' | 'UPLOAD';
}

type ScanStatus = 'IDLE' | 'RUNNING' | 'PAUSED';

const Scanner: React.FC<ScannerProps> = ({ onScanComplete, mode }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<ScanStatus>('IDLE');
  const statusRef = useRef<ScanStatus>('IDLE');
  
  const [isProcessing, setIsProcessing] = useState(false);
  
  // Voice State
  const [voiceText, setVoiceText] = useState<string>('');
  const voiceTextRef = useRef<string>(''); 
  const recognitionRef = useRef<any>(null);

  // Trigger Timers
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync status to ref
  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  // Start Camera with Maximum Resolution
  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        video: { 
            facingMode: 'environment',
            // Request 4K resolution if available, fallback to 1080p
            width: { ideal: 3840 }, 
            height: { ideal: 2160 }
        } 
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        // Wait for track to start to get real dimensions
        const track = stream.getVideoTracks()[0];
        const settings = track.getSettings();
        console.log(`Camera Active: ${settings.width}x${settings.height}`);
      }
    } catch (err) {
      console.error("Camera access denied:", err);
      alert("Không thể truy cập camera. Vui lòng cấp quyền.");
    }
  };

  const stopCamera = () => {
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach(track => track.stop());
      videoRef.current.srcObject = null;
    }
  };

  // --- Core Logic: Capture & Scan ---
  const performCapture = async (pageNumber: string) => {
    if (!videoRef.current || !canvasRef.current || statusRef.current !== 'RUNNING') return;

    setIsProcessing(true);
    
    try {
        const context = canvasRef.current.getContext('2d');
        if (context) {
          // Set canvas dimensions to match video source exactly for 1:1 pixel mapping
          const vWidth = videoRef.current.videoWidth;
          const vHeight = videoRef.current.videoHeight;
          
          canvasRef.current.width = vWidth;
          canvasRef.current.height = vHeight;
          
          // Draw full resolution image
          context.drawImage(videoRef.current, 0, 0, vWidth, vHeight);
          
          // ABSOLUTE ACCURACY: Use quality 1.0 (Maximum, no compression artifacts)
          const imageData = canvasRef.current.toDataURL('image/jpeg', 1.0);
          const base64Data = imageData.split(',')[1];

          // Call AI
          const result = await extractDocumentData(base64Data);
          
          // Complete
          onScanComplete({ ...result, pageNumber: pageNumber });
        }
    } catch (error) {
        console.error("Scan error", error);
    } finally {
        setIsProcessing(false);
        // Clear voice text after successful scan to ready for next
        setVoiceText('');
        voiceTextRef.current = '';
    }
  };

  // --- Voice Recognition Logic ---
  const startListening = () => {
    if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) return;
    if (statusRef.current !== 'RUNNING') return;
    if (recognitionRef.current) return;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SpeechRecognition = (window as any).webkitSpeechRecognition || (window as any).SpeechRecognition;
    const recognition = new SpeechRecognition();
    
    recognition.lang = 'vi-VN';
    recognition.continuous = true; 
    recognition.interimResults = true; // Use interim to detect speaking start/stop

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    recognition.onresult = (event: any) => {
      // Get the latest transcript
      const lastIdx = event.results.length - 1;
      const transcript = event.results[lastIdx][0].transcript;

      // Extract numbers only
      const numbers = transcript.match(/\d+/g);
      
      if (numbers) {
          // Join numbers to handle cases like "Tờ số một hai ba" -> "123"
          const page = numbers.join('');
          
          // Update UI immediately
          setVoiceText(page);
          voiceTextRef.current = page;

          // --- THE SYNC LOGIC ---
          // Reset the silence timer every time user speaks
          if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);

          // If user stops speaking for 1.0 seconds, TRIGGER SCAN
          // Reduced slightly to feel snappier but still safe
          silenceTimerRef.current = setTimeout(() => {
              if (statusRef.current === 'RUNNING' && !isProcessing && voiceTextRef.current) {
                  // Double check voiceText is not empty
                  performCapture(voiceTextRef.current);
              }
          }, 1000); 
      }
    };

    recognition.onend = () => {
      recognitionRef.current = null;
      if (statusRef.current === 'RUNNING') {
         // Auto restart if it stops unexpectedly
         setTimeout(() => {
             if (statusRef.current === 'RUNNING') startListening();
         }, 200);
      }
    };

    recognition.onerror = (event: any) => {
        if (event.error === 'aborted' || event.error === 'no-speech') return;
    };

    recognitionRef.current = recognition;
    try {
        recognition.start();
    } catch(e) { /* ignore */ }
  };

  const stopListening = () => {
    if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
    if (recognitionRef.current) {
      try { 
          recognitionRef.current.onend = null;
          recognitionRef.current.onerror = null;
          recognitionRef.current.abort(); 
      } catch(e) {}
      recognitionRef.current = null;
    }
  };

  // --- Lifecycle ---
  useEffect(() => {
    if (mode === 'CAMERA') {
      startCamera();
    } else {
      stopCamera();
      stopListening();
      setStatus('IDLE');
    }
    return () => {
        stopCamera();
        stopListening();
        if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  useEffect(() => {
    if (status === 'RUNNING') {
        startListening();
        // Removed the old setInterval loop. Now completely driven by Voice Events.
    } else {
        stopListening(); 
        if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  // File Upload Handler
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessing(true);
    const reader = new FileReader();
    reader.onloadend = async () => {
      const base64Data = (reader.result as string).split(',')[1];
      try {
        const result = await extractDocumentData(base64Data);
        onScanComplete({ ...result, pageNumber: voiceTextRef.current || 'Upload' });
      } catch (error) {
        alert("Lỗi đọc file.");
      } finally {
        setIsProcessing(false);
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="flex flex-col items-center w-full max-w-2xl mx-auto p-4 bg-white rounded-xl shadow-lg border border-gray-100">
      
      {/* Viewport */}
      <div className="relative w-full aspect-[4/3] bg-black rounded-lg overflow-hidden mb-4 shadow-inner ring-4 ring-gray-100">
        {mode === 'CAMERA' ? (
          <>
            <video 
                ref={videoRef} 
                autoPlay 
                playsInline 
                muted
                className={`w-full h-full object-cover transition-opacity ${status === 'PAUSED' ? 'opacity-50' : 'opacity-100'}`} 
            />
            {status === 'RUNNING' && !isProcessing && (
                <div className="absolute top-4 right-4 z-10 flex gap-2">
                    <div className="bg-red-600 text-white text-xs px-3 py-1.5 rounded-full flex items-center gap-2 font-bold shadow-md animate-pulse">
                        <div className="w-2 h-2 bg-white rounded-full animate-ping" /> LIVE
                    </div>
                </div>
            )}
            
            {/* Focus Frame Guide for Accuracy */}
            {status === 'RUNNING' && (
                <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                    <div className="w-[80%] h-[60%] border-2 border-white/50 rounded-lg flex flex-col justify-between">
                        <div className="flex justify-between">
                            <div className="w-4 h-4 border-t-2 border-l-2 border-red-500 rounded-tl-lg"></div>
                            <div className="w-4 h-4 border-t-2 border-r-2 border-red-500 rounded-tr-lg"></div>
                        </div>
                        <div className="flex justify-between">
                            <div className="w-4 h-4 border-b-2 border-l-2 border-red-500 rounded-bl-lg"></div>
                            <div className="w-4 h-4 border-b-2 border-r-2 border-red-500 rounded-br-lg"></div>
                        </div>
                    </div>
                </div>
            )}
          </>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-gray-50 text-gray-500">
             <Upload className="w-16 h-16 mb-4 text-vip-500" />
             <input type="file" accept="image/*" onChange={handleFileUpload} className="cursor-pointer" />
          </div>
        )}
        
        {/* Processing Overlay */}
        {isProcessing && (
          <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center z-20 text-white backdrop-blur-sm transition-all">
            <ScanEye className="w-20 h-20 animate-pulse text-vip-400 mb-6" />
            <span className="text-xl font-bold tracking-widest text-transparent bg-clip-text bg-gradient-to-r from-vip-300 to-vip-500">
                AI ANALYZING...
            </span>
            <div className="mt-4 flex gap-1">
                <div className="w-2 h-2 bg-white rounded-full animate-bounce delay-75"></div>
                <div className="w-2 h-2 bg-white rounded-full animate-bounce delay-150"></div>
                <div className="w-2 h-2 bg-white rounded-full animate-bounce delay-300"></div>
            </div>
            <span className="text-xs text-gray-400 mt-2">Đang trích xuất dữ liệu chính xác tuyệt đối</span>
          </div>
        )}

        <canvas ref={canvasRef} className="hidden" />
      </div>

      {/* Voice Status & Trigger Info */}
      <div className={`w-full rounded-lg p-4 mb-4 flex items-center justify-between border-2 transition-all ${voiceText ? 'bg-green-50 border-green-400 shadow-md transform scale-[1.02]' : 'bg-gray-50 border-gray-100'}`}>
          <div className="flex items-center gap-3">
              <div className={`p-2 rounded-full ${status === 'RUNNING' ? 'bg-red-100' : 'bg-gray-200'}`}>
                 <Mic className={`w-6 h-6 ${status === 'RUNNING' ? 'text-red-600 animate-pulse' : 'text-gray-400'}`} />
              </div>
              <div className="flex flex-col">
                  <span className="text-xs text-gray-500 uppercase font-semibold">Trạng thái</span>
                  <span className="text-sm text-gray-800 font-bold">
                      {status === 'RUNNING' 
                        ? (voiceText ? 'Đang chốt...' : 'Đang nghe...') 
                        : 'Đã dừng'}
                  </span>
              </div>
          </div>
          
          <div className="text-right">
             <span className="text-xs text-gray-400 block mb-1">Tờ số</span>
             <div className="flex items-center justify-end gap-2">
                 {voiceText && <Zap className="w-4 h-4 text-yellow-500 animate-bounce" />}
                 <span className={`font-mono font-black text-3xl ${voiceText ? 'text-green-600' : 'text-gray-300'}`}>
                    {voiceText || '--'}
                 </span>
             </div>
          </div>
      </div>

      {/* Controls */}
      <div className="flex items-center gap-4 w-full justify-center">
        {mode === 'CAMERA' && (
            <>
                {status === 'IDLE' && (
                    <button 
                        onClick={() => setStatus('RUNNING')}
                        className="flex items-center gap-2 px-10 py-4 bg-gradient-to-r from-green-500 to-green-700 hover:from-green-600 hover:to-green-800 text-white rounded-full font-bold text-xl shadow-xl transform active:scale-95 transition-all"
                    >
                        <Play className="fill-current w-6 h-6" /> BẮT ĐẦU QUÉT
                    </button>
                )}

                {(status === 'RUNNING' || status === 'PAUSED') && (
                    <div className="flex gap-4">
                        <button 
                            onClick={() => setStatus(status === 'RUNNING' ? 'PAUSED' : 'RUNNING')}
                            className={`flex items-center gap-2 px-8 py-3 rounded-full font-bold shadow-lg transform active:scale-95 transition-all text-white ${status === 'RUNNING' ? 'bg-yellow-500 hover:bg-yellow-600' : 'bg-green-600 hover:bg-green-700'}`}
                        >
                            {status === 'RUNNING' ? <><Pause className="fill-current" /> Tạm dừng</> : <><Play className="fill-current" /> Tiếp tục</>}
                        </button>
                        <button 
                            onClick={() => setStatus('IDLE')}
                            className="flex items-center gap-2 px-8 py-3 bg-red-600 hover:bg-red-700 text-white rounded-full font-bold shadow-lg transform active:scale-95 transition-all"
                        >
                            <Square className="fill-current" /> Dừng
                        </button>
                    </div>
                )}
            </>
        )}
      </div>

      <div className="mt-4 text-xs text-center text-gray-400 max-w-sm border-t border-gray-100 pt-3">
        <p className="font-semibold text-gray-500">Quy trình chuẩn:</p>
        1. Đọc to số tờ &rarr; 2. Giữ máy ảnh ổn định &rarr; 3. Hệ thống tự động chụp khi ngắt lời.
      </div>
    </div>
  );
};

export default Scanner;