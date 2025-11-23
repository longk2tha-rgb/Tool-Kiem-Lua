import { GoogleGenAI, Type } from "@google/genai";

// Helper to get client. Note: In a real app, never expose API keys on client.
// We use localStorage for the user-provided key as per requirements.
const getClient = () => {
  const storedKey = localStorage.getItem("GEMINI_API_KEY");
  const apiKey = storedKey || process.env.API_KEY || "";
  if (!apiKey) throw new Error("Vui lòng nhập API Key trong phần Cài đặt");
  return new GoogleGenAI({ apiKey });
};

// Sleep helper
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Retry wrapper for Gemini calls
async function withRetry<T>(
  fn: () => Promise<T>,
  retries = 3,
  delay = 2000
): Promise<T> {
  try {
    return await fn();
  } catch (error: any) {
    // Check for 429 (Resource Exhausted) or Quota related errors
    if (
      retries > 0 &&
      (error.status === 429 ||
        error.message?.includes("429") ||
        error.message?.toLowerCase().includes("quota"))
    ) {
      console.warn(`Quota hit, retrying in ${delay}ms... (${retries} left)`);
      await sleep(delay);
      return withRetry(fn, retries - 1, delay * 2); // Exponential backoff
    }
    throw error;
  }
}

export const checkApiKey = async (
  key: string
): Promise<{ valid: boolean; isQuotaError?: boolean }> => {
  try {
    const ai = new GoogleGenAI({ apiKey: key });
    await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: "test",
    });
    return { valid: true };
  } catch (e: any) {
    // Nếu lỗi là 429 hoặc quota, nghĩa là Key ĐÚNG (đã auth được) nhưng hết tiền/lượt.
    // Vẫn trả về valid = true để cho phép lưu, nhưng kèm cờ isQuotaError để cảnh báo.
    if (
      e.status === 429 ||
      e.message?.includes("429") ||
      e.message?.toLowerCase().includes("quota")
    ) {
      return { valid: true, isQuotaError: true };
    }
    return { valid: false };
  }
};

export const extractDocumentData = async (
  imageBase64: string
): Promise<{ docNumber: string; date: string; title: string }> => {
  const ai = getClient();

  // PROMPT CHUYÊN CHO VĂN BẢN HÀNH CHÍNH VIỆT NAM
  const prompt = `
Bạn là hệ thống OCR chuyên dụng cho văn bản hành chính tiếng Việt.
Nhiệm vụ của bạn là đọc hình ảnh văn bản và TRẢ VỀ DUY NHẤT một đối tượng JSON với các trường sau:

1. docNumber (Số ký hiệu):
   - Tìm chuỗi có dạng "Số: ...", "Số ...", hoặc dạng số/ký hiệu như "102/KL-CTHADS", "123/QĐ-UBND".
   - Thường nằm ở phần trên của văn bản, gần bên trái.
   - Kết quả chỉ bao gồm phần số và ký hiệu, ví dụ: "102/KL-CTHADS", "123/QĐ-UBND".
   - Bỏ các chữ "Số", "Số:", "Số :".

2. date (Ngày tháng):
   - Tìm dòng có dạng "..., ngày ... tháng ... năm ...".
   - Ví dụ: "Tuyên Quang, ngày 20 tháng 12 năm 2025".
   - Chuẩn hóa về đúng định dạng "DD/MM/YYYY".
   - Ví dụ: "Tuyên Quang, ngày 20 tháng 12 năm 2025" → "20/12/2025".

3. title (Trích yếu, tên loại và nội dung văn bản):
   - Đây là PHẦN RẤT QUAN TRỌNG.
   - Thường gồm:
       + Tên loại văn bản (QUYẾT ĐỊNH, KẾT LUẬN, THÔNG BÁO, BÁO CÁO, CÔNG VĂN, v.v.)
       + Và dòng bắt đầu bằng "V/v ..." hoặc câu mô tả nội dung chính.
   
   QUY TẮC ĐẶC BIỆT:
   - Nếu có một dòng riêng, thường viết IN HOA, căn giữa, chỉ là tên loại văn bản
     (ví dụ: "KẾT LUẬN", "QUYẾT ĐỊNH", "THÔNG BÁO"...)
     VÀ phía dưới là một dòng bắt đầu bằng "V/v ..." (ví dụ: "V/v báo cáo điều tra 2024."),
     THÌ:
       → title PHẢI LÀ sự ghép của HAI DÒNG ĐÓ theo đúng thứ tự, cách nhau một khoảng trắng.
       Ví dụ:
         Dòng 1: "KẾT LUẬN"
         Dòng 2: "V/v báo cáo điều tra 2024."
         → title = "KẾT LUẬN V/v báo cáo điều tra 2024."
   - KHÔNG ĐƯỢC bỏ chữ loại văn bản như "KẾT LUẬN", "QUYẾT ĐỊNH", "THÔNG BÁO", v.v.
   - Nếu không có dòng "V/v ..." thì title là câu thể hiện nội dung chính của văn bản,
     nhưng phải bao gồm tên loại văn bản nếu có (ví dụ: "QUYẾT ĐỊNH về việc ...").

YÊU CẦU CHUNG:
- Nếu không tìm được trường nào thì trả về chuỗi rỗng "" cho trường đó.
- KHÔNG được tự bịa ra thông tin.
- Có thể sửa các lỗi OCR cơ bản nếu chắc chắn (VD: "Sổ" → "Số", "QÐ" → "QĐ").
- Kết quả cuối cùng phải là JSON đúng cấu trúc:

{
  "docNumber": "…",
  "date": "…",
  "title": "…"
}

Chỉ trả về đúng JSON, không thêm giải thích.
`;

  try {
    const text = await withRetry(async () => {
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: {
          parts: [
            { inlineData: { mimeType: "image/jpeg", data: imageBase64 } },
            { text: prompt },
          ],
        },
        config: {
          temperature: 0, // Deterministic
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              docNumber: { type: Type.STRING },
              date: { type: Type.STRING },
              title: { type: Type.STRING },
            },
          },
        },
      });
      return response.text;
    });

    if (!text) throw new Error("AI No Response");
    return JSON.parse(text);
  } catch (error) {
    console.error("Extraction error:", error);
    // Return empty fallback instead of crashing
    return { docNumber: "", date: "", title: "" };
  }
};

export const validateBill = async (
  imageBase64: string,
  expectedAmount: number,
  expectedContent: string
): Promise<{ valid: boolean; reason: string }> => {
  const ai = getClient();

  // Updated prompt to handle the no-space requirement more intelligently
  const prompt = `Verify Bank Transfer Bill strictly:
  1. Amount must match exactly: ${expectedAmount}
  2. Content/Message must contain: "${expectedContent}" (IGNORE spaces, symbols, and case. E.g., "MUA TIN DUNG ..." matches "MUATINDUNG...").
  3. Date: Must be Today or Yesterday.
  Return JSON: valid(bool), reason(string).`;

  try {
    const text = await withRetry(async () => {
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: {
          parts: [
            { inlineData: { mimeType: "image/jpeg", data: imageBase64 } },
            { text: prompt },
          ],
        },
        config: {
          temperature: 0,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              valid: { type: Type.BOOLEAN },
              reason: { type: Type.STRING },
            },
          },
        },
      });
      return response.text;
    });

    if (!text) return { valid: false, reason: "AI error" };
    return JSON.parse(text);
  } catch (error) {
    return { valid: false, reason: "Connection error or Quota Exceeded" };
  }
};
