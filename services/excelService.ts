import { ExtractResult } from "../types";

// XLSX được load từ CDN trong index.html
declare const XLSX: any;

/**
 * Hàm chuẩn hóa text (bỏ khoảng trắng thừa, null → "")
 */
const norm = (v: any): string => (v ?? "").toString().trim();

/**
 * Tạo key duy nhất để chống trùng dòng
 * (theo Số ký hiệu + Ngày + Tiêu đề + Tờ số)
 */
const makeKey = (item: ExtractResult): string => {
  return [
    norm(item.docNumber),
    norm(item.date),
    norm(item.title),
    norm(item.pageNumber),
  ].join("||");
};

/**
 * Xuất danh sách kết quả quét ra file Excel
 * - Không lặp dòng
 * - Đúng tiêu đề cột
 * - Đúng định dạng chữ Việt
 */
export const exportToExcel = (
  data: ExtractResult[],
  fileName: string = "KiemLuaVIP_Export.xlsx"
) => {
  if (typeof XLSX === "undefined") {
    alert("Thư viện Excel chưa tải xong. Vui lòng thử lại sau giây lát.");
    return;
  }

  if (!data || data.length === 0) {
    alert("Chưa có dữ liệu để xuất Excel.");
    return;
  }

  // 1) Loại bỏ dữ liệu trống
  const cleaned = data.filter(
    (item) => norm(item.docNumber) || norm(item.date) || norm(item.title)
  );

  if (cleaned.length === 0) {
    alert("Dữ liệu quét trống, không thể xuất Excel.");
    return;
  }

  // 2) Chống trùng tuyệt đối (scan 1 văn bản nhiều lần chỉ xuất 1 dòng)
  const uniqueMap = new Map<string, ExtractResult>();
  for (const item of cleaned) {
    uniqueMap.set(makeKey(item), item);
  }
  const uniqueData = Array.from(uniqueMap.values());

  // 3) Format dữ liệu theo đúng tiêu đề cột Excel
  const formattedData = uniqueData.map((item) => ({
    "Số ký hiệu văn bản": norm(item.docNumber),
    "Ngày, tháng văn bản": norm(item.date),
    "Tên loại và trích dẫn nội dung văn bản": norm(item.title),
    "Tờ số": norm(item.pageNumber),
  }));

  // 4) Tạo sheet & workbook
  const ws = XLSX.utils.json_to_sheet(formattedData, {
    header: [
      "Số ký hiệu văn bản",
      "Ngày, tháng văn bản",
      "Tên loại và trích dẫn nội dung văn bản",
      "Tờ số",
    ],
  });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Danh sách văn bản");

  // 5) Ghi file
  XLSX.writeFile(wb, fileName);
};

/**
 * Đọc file Excel người dùng tải lên → chuyển về mảng ExtractResult
 * Hỗ trợ nhiều kiểu tiêu đề khác nhau (So ky hieu, SỐ KÝ HIỆU, …)
 */
export const importFromExcel = (file: File): Promise<ExtractResult[]> => {
  return new Promise((resolve, reject) => {
    if (typeof XLSX === "undefined") {
      return reject(
        new Error("Thư viện Excel chưa tải xong. Vui lòng thử lại sau.")
      );
    }

    const reader = new FileReader();
    reader.onerror = (err) => reject(err);

    reader.onload = (evt) => {
      try {
        const data = new Uint8Array(evt.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: "array" });

        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];

        // Đọc tất cả dữ liệu, ô trống cũng trả về ""
        const rows: any[] = XLSX.utils.sheet_to_json(worksheet, {
          defval: "",
        });

        // Helper: lấy giá trị từ nhiều tên cột có thể
        const pick = (row: any, keys: string[]): string => {
          for (const k of keys) {
            if (row[k] !== undefined && row[k] !== null && row[k] !== "") {
              return norm(row[k]);
            }
          }
          return "";
        };

        const results: ExtractResult[] = rows
          .map((row) => {
            const docNumber = pick(row, [
              "Số ký hiệu văn bản",
              "Số ký hiệu",
              "So ky hieu",
              "SỐ KÝ HIỆU VĂN BẢN",
              "SỐ KÝ HIỆU",
            ]);

            const date = pick(row, [
              "Ngày, tháng văn bản",
              "Ngày tháng",
              "Ngay thang",
              "NGÀY, THÁNG VĂN BẢN",
              "NGÀY THÁNG",
            ]);

            const title = pick(row, [
              "Tên loại và trích dẫn nội dung văn bản",
              "Trích yếu",
              "Trich yeu",
              "TÊN LOẠI VÀ TRÍCH DẪN NỘI DUNG VĂN BẢN",
              "TRÍCH YẾU",
            ]);

            const pageNumber = pick(row, [
              "Tờ số",
              "To so",
              "TỜ SỐ",
            ]);

            // Bỏ những dòng trắng hoàn toàn
            if (!docNumber && !date && !title && !pageNumber) {
              return null;
            }

            const result: ExtractResult = {
              docNumber,
              date,
              title,
              pageNumber,
            } as ExtractResult;

            return result;
          })
          .filter((x): x is ExtractResult => x !== null);

        // Chống trùng dữ liệu import
        const uniqueMap = new Map<string, ExtractResult>();
        for (const item of results) {
          uniqueMap.set(makeKey(item), item);
        }

        resolve(Array.from(uniqueMap.values()));
      } catch (err) {
        console.error("Excel import error:", err);
        reject(err);
      }
    };

    reader.readAsArrayBuffer(file);
  });
};
