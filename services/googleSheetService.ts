import { ExtractResult } from "../types";

/**
 * Đường dẫn Google Sheet (chỉ để hiển thị nếu cần, không dùng để ghi trực tiếp)
 */
export const TARGET_SHEET_URL =
  "https://docs.google.com/spreadsheets/d/1T42fRigSvyFeEjmP1qSIOzF5i8jYgS22PAuCvTueB4U/edit?usp=sharing";

/**
 * Tự động chuyển URL Web App từ /dev → /exec
 */
export const fixScriptUrl = (url: string) => {
  if (!url) return "";
  return url.endsWith("/dev") ? url.replace("/dev", "/exec") : url;
};

/**
 * Gửi dữ liệu lên Google Apps Script Webhook
 * - Dùng mode: "no-cors" để tránh lỗi CORS trên trình duyệt
 * - Độ chính xác & chống trùng đã được xử lý bên Apps Script (doPost)
 */
export const sendToGoogleSheet = async (
  scriptUrl: string,
  data: ExtractResult
) => {
  const validUrl = fixScriptUrl(scriptUrl);
  if (!validUrl) throw new Error("⚠ Chưa cấu hình URL Webhook");

  // Chuẩn hóa dữ liệu để không lỗi ký tự ẩn
  const payload = {
    so_ky_hieu: (data.docNumber || "").trim(),
    ngay_thang: (data.date || "").trim(),
    tieu_de: (data.title || "").trim(),
    to_so: data.pageNumber ? String(data.pageNumber).trim() : "",
  };

  try {
    // Dùng no-cors: trình duyệt sẽ không chặn vì CORS,
    // nếu mạng OK thì request sẽ được gửi tới Web App.
    await fetch(validUrl, {
      method: "POST",
      mode: "no-cors",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    // Với no-cors, ta không kiểm tra được status, nên coi như thành công
    return true;
  } catch (err) {
    console.error("❌ Lỗi khi gửi Google Sheet:", err);
    throw err;
  }
};
