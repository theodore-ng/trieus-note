# Rounds (trước là Tóm tắt bệnh án / Case Summary)

<img src="../logo.svg" width="48" alt="">

Mục `rounds/` của [Trieu's Note](../README.md). Giao diện tiếng Anh từ 3.1.1 (bản tóm tắt, bản xuất, các dòng chèn Phân độ / Heparin, prompt và nhận dạng giọng nói vẫn tiếng Việt), làm cho iPhone (Safari, có thể "Thêm vào Màn hình chính").

🔗 https://theodore-ng.github.io/trieus-note/rounds/

Bác sĩ đọc thông tin ca bệnh thành từng đoạn (không cần theo thứ tự bệnh án), AI (model GPT-OSS trên Groq, gói miễn phí; từ 3.6.0 thay cho Claude) chuẩn hóa thuật ngữ và xếp vào mẫu tóm tắt bệnh án; bác sĩ duyệt, bổ sung rồi xuất.

## Quản lý phòng / giường (từ 3.3.0)

- **Tab chính (từ 3.4.0)**: Ward `#` · OR `#or` · Records `#records` (ca chưa có giường, lưu trữ, ca mẫu) · Settings `#settings`; trang giường / ca / sơ đồ phòng không có thanh tab mà có nút quay lại.
- **Sơ đồ phòng** `#layout` (**Edit ward layout**): phòng chỉ có số (bỏ tên từ 3.4.0), 1–2 dãy giường, giường đánh số liên tục qua các dãy (`S.ward.rooms = [{id, no, rows: [n1, n2?], beds}]`, phòng cũ không có `rows` = 1 dãy; đồng bộ Supabase bằng dòng `__ward` trong `ttba_cases`). Sửa tay (số phòng, số giường dãy 1/2, ↑ đổi thứ tự, ✕) hoặc nói/gõ câu tự nhiên → `interpretLayout()` (AI, `LAYOUT_SCHEMA`: toàn bộ sơ đồ mới, `cu` = số phòng cũ để giữ id khi đổi số) → điền vào bảng, dòng đổi được tô → bấm Save (bệnh nhân ở giường bị bỏ chuyển sang "Without a bed").
- Màn chính: mỗi phòng là `details` thu gọn (trạng thái mở nhớ ở `trieusnote_ttba_open`), lưới giường; ca gắn giường bằng `c.loc = {room, bed}`; `c.todos`, `c.notes`, `c.discharge = {at, note}`, `c.archived` (+ `c.lastLoc`); `bn.khac` = bệnh nền khác (thẻ).
- Trang giường `#bed/<room>/<bed>`: lệnh tự nhiên (giọng nói/gõ) → `interpret()` gọi AI với `CMD_SCHEMA` (admit, replace, discharge, update, clinical, todo, note; effort low) → xem trước, sửa → `applyActions()`. **Họ tên không rời máy** (từ 3.6.0): `maskNames()` thay tên bệnh nhân đang nằm bằng `[TÊN]`, tên mới được nói trong câu (sau từ "tên", "bệnh nhân", "ông/bà"… hoặc bắt đầu bằng họ Việt phổ biến, các chữ viết hoa) bằng `[TÊN MỚI]`, `[TÊN 2]`…; `unmask()` điền lại tên thật vào kết quả trên máy. Tên không nhận ra được (vd viết thường) vẫn có thể lọt — xem trước khi Apply.
- Route: `#case/<id>/record|review|heparin|export` (trang ca). Đổi sang tiếng Anh từ 3.5.0 (trước: `#cai-dat`, `#ho-so`, `#mo`, `#phong`, `#g/…`, `#c/…/ghi|duyet|hep|xuat`).
- Ca đang nằm giường không bị tự xóa sau N ngày; chỉ ca đã lưu trữ hoặc không có giường.
- Biểu tượng AI / Google kiểu icon app cùng hàng tên app (`Cred`; viền xanh = được, viền đỏ = chưa); nút lịch mổ → Calendar nằm trong tab OR: AI kiểm tra khóa Groq bằng `GET /models` (không tốn token; nhớ trong sessionStorage `rounds_ck` theo khóa + model); Google xanh khi có token còn hạn (sessionStorage `rounds_gtok`).

## Cách dùng

0. **Xem ca mẫu** (ở danh sách ca): mở một ca bệnh nhân giả đã sắp xếp sẵn để xem giao diện, không cần khóa API.
1. **Cài đặt**: dán khóa API **Groq** (miễn phí, tạo ở console.groq.com › API Keys; nên bật **Zero Data Retention** ở Settings › Data Controls của Groq), chọn model, sửa **từ điển cá nhân** (`cách đọc = cách viết`, vd `a bê i = ABI`).
2. **+ Ca mới**: điền **thông tin người bệnh** ở đầu ca: họ tên, tuổi, giới, phòng, cân nặng, đái tháo đường, bệnh mạch vành mạn đã can thiệp, creatinin → eGFR (CKD-EPI 2021, phân độ G1–G5). **Họ tên chỉ lưu trên máy / Supabase, không gửi cho Claude**; đoạn ghi có đọc họ tên thì app cảnh báo trước khi gửi. Ở danh sách, mỗi ca hiện Họ tên · tuổi · phòng và các thẻ: phân độ PAD, Đái tháo đường, BMV mạn đã can thiệp, Suy thận Gx (eGFR < 60).
3. **Ghi**: chọn chủ đề (không bắt buộc: Bệnh sử, Tiền sử, Khám, Mạch máu, CLS, Chẩn đoán, Điều trị, Ra viện), bấm nút đỏ để đọc, bấm lại để dừng; mỗi lần là một đoạn, sửa/xóa được. **Gõ tay** để nhập (hoặc dùng micro trên bàn phím iPhone).
4. **Sắp xếp →**: gửi các đoạn (đã ẩn tên) cho AI, nhận bản theo mẫu (thường 5–30 giây).
5. **Duyệt**: mục **Chỉ số mạch máu** có nút **Phân độ**: chọn chân, triệu chứng nặng nhất, mức mất mô, W/fI, nhập ABI / áp lực cổ chân / áp lực ngón / TcPO₂ → tính Fontaine, Rutherford, WIfI (khi đau khi nghỉ hoặc mất mô) và chèn một dòng "- Phân độ (chân …): …" vào mục (thay dòng Phân độ cũ nếu có); dữ liệu nhập được nhớ theo ca. Mục trống nền vàng (chạm 🎤 để nói thẳng vào mục), chỗ cần kiểm tra màu cam (số liệu, liều, ICD-10), danh sách thuật ngữ đã chuẩn hóa. Ghi thêm đoạn rồi **Sắp xếp thêm**: Claude giữ phần đã sửa, chỉ bổ sung.
6. **Heparin**: mặc định phác đồ VTE (bolus 80 UI/kg, truyền 18 UI/kg/giờ, aPTT đích 60–100 giây; Dager 2018). Cân nặng lấy từ thông tin người bệnh; nhập túi pha (mặc định 25.000 UI/50 mL) → liều khởi đầu; nhập aPTT (và tốc độ đang truyền) → chỉnh liều theo bảng 5 mức. **Chèn vào Phương pháp điều trị** hoặc **Chép**. Phác đồ khác (NMCT + rt-PA, NSTEMI/ĐTN không ổn định, PCI theo ACT) ở mục **Nâng cao**.
7. **Xuất**: chép toàn bộ (dán vào phần mềm bệnh viện), tải Word (.doc), chia sẻ qua Bảng chia sẻ iOS. Bản xuất chỉ gồm các mục có nội dung.

## Mẫu (mẫu chung, chỉnh sau)

Người bệnh (ẩn danh) · Ngày vào viện · Lý do vào viện · Bệnh sử · Tiền sử · Khám lâm sàng · **Chỉ số mạch máu** (ABI/TBI, Doppler, Rutherford / Fontaine / WIfI, CEAP) · Cận lâm sàng · Chẩn đoán vào viện · Chẩn đoán xác định / ra viện (ICD-10 gợi ý) · Phương pháp điều trị · Tình trạng người bệnh · Hướng điều trị tiếp. Sửa danh sách ở `FIELDS` trong `ttba.js` (schema JSON và bản xuất tự theo).

## Kỹ thuật

- **Giọng nói → chữ**: Web Speech API của Safari (`vi-VN`, nhận dạng của Apple), tự bật lại khi iOS ngắt sau khoảng lặng; giữ màn hình sáng khi ghi (Wake Lock). Không có thì gõ hoặc dùng micro bàn phím. Không lưu file âm thanh.
- **Chữ → mẫu** (từ 3.6.0, theo cách của repo `vascular-patient-manage`): `llmJSON()` gọi thẳng Groq `POST https://api.groq.com/openai/v1/chat/completions` (API kiểu OpenAI, cho phép CORS) bằng `fetch`, khóa người dùng dán trên máy (`C.groqKey`); model mặc định `openai/gpt-oss-120b` (hoặc `openai/gpt-oss-20b`), `reasoning_effort` low, `temperature` 0.2, `response_format` = `json_schema` **strict** (13 mục + `can_kiem_tra` + `chuan_hoa` + `benh_nen`; Groq strict yêu cầu mọi trường `required` + `additionalProperties: false`). Gói miễn phí: ~30 lần/phút, 1.000 lần/ngày, 8.000 token/phút, 200.000 token/ngày (lỗi 413/429 có thông báo riêng). Groq không dùng dữ liệu API để huấn luyện; log tối đa 30 ngày trừ khi bật ZDR; dữ liệu ở Mỹ. Điều khoản Groq không cho xử lý PHI khi chưa có BAA và không dùng làm tư vấn y khoa — vì vậy họ tên được ẩn và mọi kết quả đều phải được bác sĩ duyệt. Khi mở bản 3.6.0 lần đầu, khóa Claude cũ trên máy bị xóa.
- **Dữ liệu**: localStorage của trình duyệt (`trieusnote_ttba_v1` ca bệnh, `trieusnote_ttba_cfg` cài đặt + khóa). Từ 2.12.0, khi đã đăng nhập Trieu's Note thì ca bệnh đồng bộ lên Supabase, bảng `ttba_cases` (`id`, `user_id`, `data` jsonb = cả ca, `updated_at`; RLS theo người dùng; SQL trong `supabase/schema.sql`). Ca sửa sau cùng được giữ; ca đã đồng bộ mà Supabase không còn thì coi như đã xóa ở máy khác; mất mạng thì các lần xóa được nhớ trong `S.gone` để làm sau. Khóa API và cài đặt không đồng bộ. Tự xóa ca không sửa sau N ngày (mặc định 30), áp dụng cả trên Supabase. Ngoài Supabase (khi đăng nhập), nội dung chỉ rời máy khi gọi AI (Sắp xếp, lệnh giường, sơ đồ phòng — gửi tới Groq, đã ẩn tên).
- **Ẩn danh**: nhắc không đọc họ tên/số hồ sơ; trước khi gửi, quét các dấu hiệu định danh (tên, dãy số giống SĐT/căn cước, số hồ sơ) và hỏi lại; tên được thay bằng `[ẩn]` ngay trên máy (`maskNames`), các định danh khác AI được dặn thay bằng `[ẩn]`.
- **Phân độ PAD**: `pad.js` = logic của app PAD Classification cũ (đã gộp vào đây từ 3.0.0), chuyển nguyên trạng từ `scripts/pad/classification.py`; sửa logic phải sửa cả hai, chạy `pytest scripts/pad/tests` và `scripts/pad/parity.py` (phải OK). Cảnh báo lâm sàng giữ tiếng Anh như bản gốc (để parity khớp); mô tả giai đoạn hiển thị tiếng Việt trong `ttba.js`.
- **Heparin**: `heparin.js` = logic của app Heparin IV Calc. cũ (gộp vào đây từ 3.1.0), chuyển nguyên trạng từ `scripts/heparin/*.ts`; sửa logic phải sửa cả hai và chạy `scripts/heparin/parity.py` (phải OK). Trạng thái theo ca ở `c.hep` (phác đồ, túi pha, tốc độ, aPTT).
- **Thông tin người bệnh**: `c.bn` = {ten, tuoi, gioi, phong, can_nang, dtd, bmv, creat}; `buildPrompt` gửi kèm mọi trường trừ `ten`. Schema có thêm `benh_nen` để AI điền sẵn bệnh nền.
- **OR schedule → Google Calendar** (`orschedule.js`, từ 3.2.0): bản chuyển từ repo riêng `operation-schedule` (Python: `schedule_parser.py`, `subspecialty.py`, `calendar_updater.py`, `email_reader.py`), giữ nguyên quy tắc phân nhóm, bảng dịch, định dạng tiêu đề/mô tả, nhãn Gmail `schedule-processed`, kiểm tra trùng theo tiền tố "OR Schedule"; đã so tiêu đề + mô tả với bản Python trên file lịch mổ mẫu (khớp). Đăng nhập bằng Google Identity Services (token 1 giờ, scope `gmail.modify` + `calendar.events`), Client ID loại Web application với origin `https://theodore-ng.github.io`, lưu trong `trieusnote_ttba_cfg` (`gClientId`, `gCalendarId`, `orDays`). Đọc Excel bằng SheetJS 0.18.5 (cdnjs), chỉ các cột STT, PMO, KHOA, CHẨN ĐOÁN, PP PHẨU THUẬT; không lưu file. Sửa quy tắc/bảng dịch: sửa `orschedule.js` (repo Python không còn là bản chính khi đã tắt lịch chạy).
- **Tab OR** (từ 3.4.0): lịch mổ Hôm nay / Ngày mai, `ORS.fetchDay()` tìm email "lịch mổ" mới nhất trong 7 ngày có ngày đó ở tiêu đề (kể cả email đã gắn nhãn; chỉ đọc, không gắn nhãn, không ghi Calendar), nhóm theo phòng mổ, thứ tự trong phòng (tính trên mọi khoa), tên phẫu thuật + chẩn đoán gốc tiếng Việt, thẻ phân nhóm. Không có tên bệnh nhân. Lưu trên máy 7 ngày (`trieusnote_ttba_or`); bấm ⟳ cũng lưu kết quả vào đây. Kiểm thử: `window.__TTBA_OR_MOCK__(date)`.
- Khóa Groq dùng chung với Vascular Flow (cùng origin): đọc/ghi localStorage `groq_api_key` (`SHARED_GROQ`) — Rounds chưa có khóa thì lấy từ đó; Save trong Settings ghi lại.
- Kiểm thử: `window.__TTBA_MOCK__(body)` thay lời gọi Groq bằng hàm giả, nhận body yêu cầu và trả về dạng `{choices: [{message: {content}}], usage}` (không gửi dữ liệu).

## Điểm cần lưu ý

- Dữ liệu sức khỏe là dữ liệu cá nhân nhạy cảm (NĐ 13/2023/NĐ-CP, Luật Bảo vệ dữ liệu cá nhân 2025). Khi đồng bộ, ca bệnh nằm trên Supabase ở dạng đọc được (không mã hóa đầu-cuối, người dùng chọn) và máy chủ ở nước ngoài; đối chiếu quy định của bệnh viện trước khi dùng với ca thật.
- Mã ICD-10 và mọi nội dung do AI sắp xếp phải được bác sĩ kiểm tra.
- Nhận dạng tiếng Việt của Safari trên iPhone cần thử thực tế (quyền Micro + Nhận dạng giọng nói khi bấm ghi lần đầu).
