# Nhật ký thay đổi

Phiên bản theo semver: sửa lỗi và điều chỉnh nhỏ → patch, cập nhật lớn → minor, đổi cấu trúc tab hoặc mô hình dữ liệu → major. Số phiên bản là tham số `?v=` trong các file `index.html`.

## 3.28.0 – 28/12/2026
- Rounds › OR: lịch mổ đưa vào **Calendar của iPhone** thay cho Google Calendar. Nút **Check new schedule emails** đọc email lịch mổ mới trong Gmail như trước (Pt tim, một sự kiện cả ngày cho mỗi ngày mổ, không tên bệnh nhân, gắn nhãn `schedule-processed`), rồi tạo file lịch `.ics`. Bấm **Add to iPhone Calendar** → iPhone hiện bảng **Add All**. Nếu nút không mở được file (khi chạy từ biểu tượng ngoài màn hình chính), dùng **Share .ics** để chia sẻ file rồi mở bằng Calendar.
- File của lần chạy gần nhất có ngày mới được giữ trên máy (`trieusnote_ttba_orics`), nên bấm thêm lại được nếu lỡ đóng bảng của iPhone. App không kiểm tra được Calendar của iPhone: việc chống trùng dựa vào nhãn Gmail.
- Đăng nhập Google chỉ còn xin quyền Gmail (bỏ quyền `calendar.events`); Settings bỏ ô Calendar ID.

## 3.27.0 – 25/12/2026
- Notes › PACS: ghi chú chỉ là chỗ trung chuyển. VasDesk lấy link về máy rồi chuyển ghi chú vào Archive; ghi chú PACS trong Archive tự xóa hẳn sau 30 ngày, danh sách hiện số ngày còn lại. Ghi chú khác trong Archive không bị xóa; ghi chú PACS còn chờ (`pacs-queued`, `pacs-error`) cũng không.
- Notes › + PACS: quét lại một link đã lưu trữ thì ghi chú chờ VasDesk lại từ đầu, giữ phần My notes.

## 3.26.2 – 25/12/2026
- Notes › + PACS: mã QR hoặc chữ thuộc dạng nào cũng thêm được ngay khi bấm Add, không báo sai định dạng và không hỏi lại. Dạng khác link VR-PACS vẫn mang tag `pacs-other`.
- Mở app khi có mạng luôn lấy trang mới nhất (trước đây có thể chậm tới 10 phút sau khi phát hành vì bộ nhớ đệm của trình duyệt).

## 3.26.1 – 25/12/2026
- Notes › + PACS: mã QR hoặc chữ không phải link VR-PACS vẫn thêm được vào ghi chú (tag `pacs`, `pacs-other`, giữ nguyên nội dung) để xử lý sau. VasDesk không tải các ghi chú này.

## 3.26.0 – 25/12/2026
- Notes › + PACS: mở hộp có ô dán link, nút **Scan QR code** (camera sau của điện thoại) và **QR from a photo**. Link đọc được điền vào ô, bấm Add mới tạo ghi chú. Mã QR không phải link VR-PACS thì hiện nội dung và báo lỗi.
- Đọc mã ngay trên máy bằng `zxing-wasm` (MIT, khoảng 1 MB, chỉ tải khi quét lần đầu); không gửi hay lưu hình. Camera tắt khi đọc xong, đóng hộp hoặc chuyển sang app khác.
- Dòng hướng dẫn trong ghi chú PACS đổi thành mở trang Data trong VasDesk.

## 3.25.1 – 24/12/2026
- Notes › + GitHub: ghi chú chỉ gắn tag `github`, bỏ tag ngôn ngữ (Rust, C#…). Ngôn ngữ vẫn có trong bảng Info và tìm được bằng ô tìm kiếm.
- Notes › + PACS: dòng hướng dẫn trong ghi chú đổi thành bấm "Check data" trong VasDesk.

## 3.25.0 – 22/12/2026
- Finance › Thị trường › Vàng Việt Nam: khối mới **Độ trễ so với thế giới và dự báo phiên tới**. Biểu đồ SJC mua vào và thế giới quy đổi trong 60 ngày, vùng tô là phần chênh. Mô hình trễ phân phối trên biến động ngày (`goldLag()`, ước lượng lại trên trình duyệt) cho thấy SJC theo khoảng 0,39 phần biến động thế giới trong cùng ngày, 0,73 sau 1 phiên và 0,61 sau 2 phiên; phần còn lại đi vào premium. Khối này so 5 ngày gần nhất với nhịp thường lệ để thấy SJC đang "chưa kịp theo" hay đã theo đúng nhịp, và dự báo giá mua vào của phiên kế tiếp kèm khoảng 8/10. Dự báo chỉ hiện khi kiểm tra ngoài mẫu (ước lượng lại mỗi ngày) tốt hơn cách đoán "giữ giá"; không dự báo từ 3 phiên trở đi vì kiểm tra cho thấy không tốt hơn. Giá SJC trực tiếp hôm nay (chưa có giá thế giới cùng ngày) được để riêng, dùng để đối chiếu.
- Hộp "Bức tranh mới" (nút ↻) thêm dòng SJC phiên tới.
- Mục "Vàng trong nước: chính sách và cung cầu" cập nhật đến 22/12/2026 (hạn mức nhập khẩu 2027, Thông tư 56/2026, premium tháng 12, Fed, thuế 0,1% chưa thu). Mục này có ngày riêng (`gold.asOf` trong `vn_outlook.json`) và được cập nhật hằng tháng; nút ↻ nhắc khi đã quá 35 ngày.

## 3.24.1 – 21/12/2026
- Notes › + PACS: nhận cả link chia sẻ VR-PACS không có `http://` ở đầu (copy từ PACS thường thiếu, trước đây báo "not a VR-PACS share link"); link được lưu kèm `http://` để chương trình tải trên PC tìm thấy.

## 3.24.0 – 17/12/2026
- Notes: nút **+ PACS** cạnh + GitHub. Dán link chia sẻ VR-PACS (`…/viewershare/?params=…`) → ghi chú có tag `pacs`, `pacs-queued`. Trình duyệt không tự tải được (server bệnh viện dùng http): trên PC chạy `vrpacs_notes.py` (repo riêng slicer-vascular-planner) để tải CTA + series không cản quang dạng nén vào `C:\DICOM data`, rồi ghi tóm tắt (tên rút gọn, ngày chụp, thư mục, series, dung lượng) vào ghi chú, xoá link, đổi tag thành `pacs-done`; lỗi (link hết hạn…) → `pacs-error` kèm lý do, giữ link để thử lại. Phần "## My notes" được giữ.

## 3.23.2 – 17/12/2026
- Rounds › Settings › Data: hiện trạng thái đồng bộ (trước chỉ ở tab Records, đang ẩn dạng dev); tiêu đề mục ghi synced / sync failed / this device only; dòng thống kê OR chỉ ghi "saved to your account" khi đồng bộ thật sự chạy.

## 3.23.1 – 17/12/2026
- Export all data: bảng chưa được tạo trên Supabase (vd `ttba_cases` khi Rounds chưa bật đồng bộ) không làm hỏng việc xuất; file ghi `null` + `missingTables`, dữ liệu của mục đó lấy từ `localStorage` của máy đang dùng, và có thông báo sau khi tải.

## 3.23.0 – 17/12/2026
- App cá nhân: một tài khoản duy nhất. Bỏ bảng `profiles`, vai trò admin/user và nhãn "Quản trị" ở Finance; tên hiển thị lấy từ email đăng nhập. Trang đăng nhập không còn câu "tài khoản do quản trị viên tạo".
- Trang chủ: nút **Export all data** (khi đã đăng nhập) tải một file JSON lưu trữ toàn bộ dữ liệu của tài khoản: `portfolios` (Finance), `notes` (kể cả lưu trữ, thùng rác), `ttba_cases` (ca bệnh Rounds, sơ đồ phòng, thống kê OR, cài đặt `__cfg`), cùng cài đặt của app trên máy đang dùng (không gồm token Google, không gồm bộ đệm giá thị trường). Đọc theo trang 1.000 dòng; lỗi ở bảng nào thì báo lỗi, không xuất file thiếu.
- `supabase/schema.sql`: bỏ phần `profiles`; câu `drop table if exists public.profiles;` để tự chạy sau khi đã xuất dữ liệu.

## 3.22.2 – 16/12/2026
- Rounds › OR: nhận cả email lịch mổ không có chữ "lịch mổ" trong tiêu đề (phòng mổ có lúc gửi tiêu đề trống, bản chuyển tay chỉ còn "Fwd:"): tìm thêm theo tên file "CHƯƠNG TRÌNH …"; ngày lấy từ tiêu đề → tên file → dòng tiêu đề trong bảng. Áp dụng cho Schedule, Statistics và nút Update OR schedule → Calendar.

## 3.22.1 – 13/12/2026
- Notes: bỏ nút **Paste** (người dùng không dùng); hàng nút chỉ còn **+ GitHub**. Nhận ghi chú từ phím tắt iPhone (`#import&body=…`) vẫn giữ.
- Build Danh mục kỹ thuật: chữ trích từ PDF Bộ Y tế được lưu lại trên máy, `build_all.py` từ ~40 s còn ~3 s; trang build ra không đổi.

## 3.22.0 – 07/12/2026
- Rounds: thanh tab xếp lại theo mức dùng thực tế: **OR → Utilities → Ward → Records → Settings**. Mở Rounds (cả từ trang chủ) vào thẳng OR thay cho Ward.
- Ward và Records hiện mờ, nhãn "· dev" (đang phát triển); chạm vào chỉ báo "… is in development". Dữ liệu bệnh nhân và các trang này vẫn giữ nguyên; mở `rounds/#ward` vẫn vào được Ward nếu cần.
- Trang chủ: mô tả thẻ Rounds đổi thành "OR schedule, statistics, bedside tools."

## 3.21.4 – 04/12/2026
- Finance › lộ trình bán vàng: không bán 0,5 lượng nữa vì thực tế không bán lẻ được nửa lượng. Khi vàng TG dưới ngưỡng hỗ trợ nhưng premium trên ngưỡng cao, mặc định **bán 1 đợt cơ bản** (1 lượng), bỏ phần bán thêm vì vàng TG đang yếu. Chỉnh quy tắc đổi ô tỷ lệ thành lựa chọn "Bán 1 đợt (không bán thêm)" / "Tạm dừng". Cài đặt cũ 0,5 được hiểu là "Bán 1 đợt". `run.py` và file "Xuất cho run.py" dùng cùng quy tắc.

## 3.21.3 – 04/12/2026
- Finance › nút ↻: hộp "Bức tranh mới" có thêm dòng **Lộ trình bán vàng** — đợt tháng này và lý do, tháng dự kiến xong, số lượng còn lại — tính lại từ giá mới. Khi khác lần làm mới trước trong cùng tháng (vd tạm dừng → bán 0,5 lượng, xong 06/2027 → 07/2027) thì ghi rõ thay đổi và tô cảnh báo; bấm Xem › để mở mục Giảm tỷ trọng vàng. Lịch bán ở Thực thi và trong hộp dùng chung một hàm (`glideSchedule`).

## 3.21.2 – 04/12/2026
- Finance › lộ trình bán vàng (quyết định 04/12/2026): khi vàng TG dưới ngưỡng hỗ trợ nhưng premium trên ngưỡng cao, bán **nửa đợt** (0,5 lượng) thay vì tạm dừng, để giữ một phần premium mà vẫn tiếp tục chuyển dịch cơ cấu. Premium dưới ngưỡng thấp vẫn dừng hẳn. Tỷ lệ chỉnh được ở Chỉnh quy tắc ("Dưới hỗ trợ + premium cao: bán (phần đợt)", mặc định 0,5); file "Xuất cho run.py" mang theo tỷ lệ này.

## 3.21.1 – 04/12/2026
- Trang chủ: icon của Rounds đổi từ micro (từ thời app còn là ghi âm tóm tắt bệnh án) sang ống nghe, hợp với quản lý bệnh nhân theo buồng và lịch mổ.
- Finance: khi cùng lúc có tín hiệu tạm dừng bán vàng (vàng TG dưới ngưỡng hỗ trợ) và tín hiệu bán thêm (premium cao), Việc cần làm và Rà soát danh mục nói rõ quy tắc tạm dừng đang được ưu tiên, thay vì vừa ghi "premium cao, có lợi khi bán" vừa ghi "tạm dừng". Quy tắc không đổi.

## 3.21.0 – 04/12/2026
Chỉnh giao diện theo checklist của skill unslop (github.com/heydamir/unslop), giữ các lựa chọn riêng của người dùng (góc 2px, dòng ca trước in nghiêng, biểu đồ nhỏ NAV).
- Nhãn nhỏ không còn viết HOA giãn chữ: chữ thường kiểu câu, đậm 600, lớn hơn 1px (Rounds: Major/Minor, By weekday, nhãn dãy giường, tiêu đề mục trong ca; Procedures: Tham khảo, tiêu đề mục và nhãn giá trong thẻ; Finance: nhãn "Bức tranh mới", Heparin).
- Emoji làm icon được thay: Rounds ⚠ ☐ ⟳ → icon nét cùng bộ với thanh tab (ghi chú, việc cần làm, Add to Google Calendar, lỗi đồng bộ); Notes 📌 → icon ghim nét; Finance ✅ → ✓, ⏸/⏳ trong Việc cần làm → ‖ / …, ⚠ ở mã cổ phiếu có rủi ro → icon nét.
- Rounds trên laptop (≥ 1000px, người dùng chọn từ bản xem trước): nội dung rộng tới 1240px; Ward xếp các phòng 2 cột; OR › Schedule đặt Tomorrow và Today song song (chưa có lịch ngày mai thì Today chiếm hết chiều rộng). Điện thoại giữ nguyên.

## 3.20.0 – 04/12/2026
- Rounds › OR › Statistics: khung **ngày thiếu dữ liệu** — liệt kê các ngày thường (thứ 2–6) trong kỳ đang xem, từ ngày đầu có dữ liệu đến hôm nay, chưa có số liệu; nút **Check and add missing days** tải lịch các ngày đó từ Gmail và thêm vào thống kê. Ngày kiểm tra mà không có email lịch mổ (nghỉ lễ, không mổ) được đánh dấu đã kiểm trên máy để không báo lại.
- Lịch mổ có tiêu đề email không ghi ngày (vd "LỊCH MỔ (bổ sung)"): đọc ngày từ dòng tiêu đề trong file Excel — áp dụng cho lịch Today/Tomorrow và tải lịch sử. Email có ngày trong tiêu đề vẫn được ưu tiên cho cùng ngày.
- Nhắc lại cách dữ liệu vào thống kê: mỗi lần lịch một ngày được tải ở Schedule, số ca ngày đó được ghi vào thống kê và tài khoản; lưu theo ngày nên tải lại chỉ ghi đè, không cộng trùng.

## 3.19.2 – 03/12/2026
- Procedure Catalog: ô "AI" nằm sát cuối khung tìm kiếm, nút xóa × đứng ngay trước nó.

## 3.19.1 – 03/12/2026
- Procedure Catalog: ô AI assist gọn lại thành ô vuông nhỏ chữ "AI" trong ô tìm kiếm — nền trắng khi tắt, nền xanh dương khi bật; ô tìm kiếm rộng ra lại (ô tick vẫn dùng được bằng bàn phím, có nhãn cho trình đọc màn hình).

## 3.19.0 – 03/12/2026
- Procedure Catalog: nút "Hỏi AI" thành ô tick **AI assist** trong ô tìm kiếm. Bật: gõ câu hỏi tự nhiên, ngừng gõ khoảng 1 giây (hoặc nhấn Enter) là AI tìm, không gọi AI theo từng phím; bỏ tick là về tìm thường ngay. Trạng thái tick được nhớ trên máy; câu hỏi cũ bị bỏ qua khi đã gõ câu mới.
- Rounds trên laptop / màn hình rộng (≥ 1000px): thanh tab chuyển từ đáy màn hình sang cột bên trái, trang dùng hết chiều cao; điện thoại giữ thanh tab ở đáy.

## 3.18.0 – 03/12/2026
- Procedure Catalog: nút **Hỏi AI** trong ô tìm kiếm — gõ câu hỏi tự nhiên (vd "mổ bắc cầu mạch máu chân có bảo hiểm", "thủ thuật laser tĩnh mạch dưới 5 triệu"). AI Groq chuyển câu hỏi thành bộ lọc (cụm từ tên kỹ thuật kèm từ đồng nghĩa, phẫu thuật/thủ thuật, chuyên khoa, phân loại TT50, tuyến, BHYT, khoảng giá TT13), trang lọc trên máy rồi AI chọn và xếp các kỹ thuật thật sự phù hợp; có link xem cả danh sách khớp bộ lọc. Chỉ gửi câu hỏi, tên chuyên khoa và tên các kỹ thuật trong danh sách rút gọn.
- Nút chỉ hiện khi máy đã có khóa Groq lưu trong Rounds (cùng trang web); lỗi AI thì tự quay về tìm thường.

## 3.17.0 – 03/12/2026
- Rounds › OR › Statistics: thống kê lưu vào tài khoản (dòng `__orstats` của Supabase, chỉ số ca theo nhóm mỗi ngày — không tên, không chẩn đoán), nên mọi máy đã đăng nhập thấy ngay lịch sử, không phải tải lại từ Gmail trên điện thoại. Gộp theo ngày: ngày do AI phân nhóm thắng ngày phân nhóm theo từ khóa.
- Settings › Data: nút **Import OR statistics (.json)** để nạp thống kê lịch sử được tính sẵn trên máy tính (script riêng ngoài repo đọc Gmail chỉ-đọc + Excel, phân nhóm sẵn); chỉ nhận ngày và nhóm hợp lệ.

## 3.16.2 – 03/12/2026
- Rounds › OR › Schedule: mục Tomorrow chỉ hiện khi đã có lịch mổ ngày mai; chưa có email lịch thì ẩn hẳn (vẫn tự kiểm tra Gmail ở nền, có lịch thì hiện ra).

## 3.16.1 – 03/12/2026
- Rounds › OR: dòng tóm tắt các ca trước chữ nhỏ, in nghiêng, nằm trên nền màu của nhóm, có vạch đứt ngăn với danh sách ca trong ngày.
- Đăng nhập Google của Rounds được giữ khi đóng/mở lại app hoặc khi có bản mới (lưu ở localStorage thay vì sessionStorage), trong thời hạn token của Google (1 giờ); đăng xuất Trieu's Note thì xóa luôn token này.

## 3.16.0 – 03/12/2026
- Rounds › OR › Schedule: mỗi nhóm có màu theo mức độ (Major teal · Intermediate vàng đất · Minor xanh lam · Cardiac tím; vạch màu bên trái, đầu nhóm tô nhạt) và thu gọn được (bấm đầu nhóm; nhớ trong phiên; Cardiac mặc định đóng). Biểu đồ Statistics dùng cùng ba màu.
- Tóm tắt các ca trước chỉ còn ở nhóm Minor, hiện một lần dưới đầu nhóm, mỗi phòng một dòng ("OR 2 · after 2 cases: thyroid tumour RFA ×2", tính trước ca đầu tiên của nhóm trong phòng đó); AI chỉ dịch các ca được hiện.
- Thay đoạn động mạch chủ lên / quai / gốc (Bentall, vòi voi…) luôn tính là ca tim, kể cả danh sách đã được AI phân nhóm trước đó.
- Statistics: khi có khóa Groq, nút Load tải lại các ngày đang phân nhóm theo từ khóa và cho AI phân nhóm lại (chỉ gửi chẩn đoán + tên phẫu thuật đã che tên, mỗi lần 40 mục, tự chờ khi chạm giới hạn gói miễn phí; dừng giữa chừng thì bấm lại để làm tiếp).

## 3.15.3 – 03/12/2026
- Rounds › OR: phần các ca trước trong phòng chỉ còn một dòng tóm tắt "After N cases: …" ngay dưới tên phẫu thuật, bỏ khối bấm mở danh sách từng ca (người dùng chỉ cần tóm tắt gọn).

## 3.15.2 – 03/12/2026
- Rounds › OR › Schedule: ca không phải ca đầu trong phòng mổ có dòng thu gọn "After N cases: …" tóm tắt các ca mổ trước đó cùng phòng (mọi khoa, vd "thyroid tumour RFA ×2"); mở ra xem từng ca: thứ tự, giờ (khi file lịch có cột GIỜ / THỜI GIAN), tên phẫu thuật, khoa. Tên phẫu thuật ngắn tiếng Anh do AI viết (gọi riêng, có cache; lỗi thì giữ tiếng Việt); họ tên bệnh nhân của các ca trước không được lưu và không gửi AI. Danh sách đã lưu từ bản cũ cần bấm Reload from Gmail để có phần này.

## 3.15.1 – 03/12/2026
- Logo Trieu's Note sang tông teal cho đồng bộ bảng màu Clinical calm (thân teal `#1f8a82`, viền `#0b4f4b`, vùng sáng `#7cc8bf`; đồng xu giữ màu vàng). Sinh lại `favicon-32.png` và `apple-touch-icon.png` từ lưới ô của `logo.svg` (cùng bố cục cũ; nền icon màn hình chính = màu thẻ mới `#fffcf6`).

## 3.15.0 – 03/12/2026
Diện mạo mới cho toàn bộ Trieu's Note theo bản review bằng skill ui-ux-pro-max (người dùng chọn phương án B "Clinical calm").
- Bảng màu: màu nhấn teal `#0f6b66` (nhóm bảng màu y khoa của skill) trên nền giấy kem; mọi màu chữ đạt WCAG AA (≥ 4,5:1 trên nền và thẻ: chữ phụ, xanh tăng, đỏ giảm, cam cảnh báo đều đậm hơn), màu biểu đồ và viền ô nhập ≥ 3:1 (token mới `--field` cho viền ô nhập; `--line` chỉ cho đường kẻ). Trang Procedures và biểu đồ Statistics của Rounds theo cùng bảng màu.
- Góc vuông: thẻ, ô nhập, nút, bảng, hộp thoại chuyển từ bo tròn sang góc gần vuông (2px), hợp với chất giấy in; các hình tròn (số giường, nút ⋯, nút ghi âm, chấm màu) giữ nguyên.
- Vòng focus rõ khi dùng bàn phím ở mọi nút và link; tôn trọng cài đặt "Giảm chuyển động" của hệ thống.
- Rounds: icon micro SVG thay cho emoji 🎤; nút micro ở thanh lệnh có nhãn cho VoiceOver.

## 3.14.6 – 03/12/2026
- Rounds: cài đặt đi theo tài khoản. Khi đã đăng nhập Trieu's Note, khóa Groq, model, từ điển cá nhân, Google Client ID, Calendar ID, số ngày đọc lịch và số ngày tự xóa được lưu vào tài khoản (dòng `__cfg` của bảng `ttba_cases`, chỉ chủ tài khoản đọc được) khi bấm Save trong Settings; máy nào đăng nhập cũng tự nhận. Bản sửa sau cùng được giữ; máy đã có khóa từ trước tự đưa lên nếu tài khoản chưa có. Cách nhận giọng nói (Whisper / iPhone) vẫn riêng từng máy.

## 3.14.5 – 03/12/2026
- Rounds › OR › Statistics (chế độ Year): nhóm có trung bình dưới 1 ca/tháng (vd dưới 6 ca trong 6 tháng; số tháng = số tháng có dữ liệu trong năm) được gộp vào "Other vascular", ở cả danh sách tổng kết và bảng nhiệt, kèm dòng ghi các nhóm đã gộp và số ca. Cột chồng theo mức phức tạp vẫn tính mỗi ca vào đúng mức của nó. Chế độ Month không gộp.

## 3.14.4 – 03/12/2026
- Finance: biểu đồ thưa hơn theo trục ngang. Diễn biến giá trị danh mục (Hiệu quả), Giá vàng và hai biểu đồ premium / chênh lệch mua–bán (Vàng Việt Nam) vẽ mỗi tuần một điểm (phiên cuối tuần; khung dài hơn thì 2 tuần / 1 tháng một điểm), tối đa khoảng 60 điểm, thay vì từng phiên; khung 3M vẫn theo ngày. Điểm cuối luôn là giá mới nhất; lần bán vàng hiện ở điểm đầu tiên từ ngày bán. Nhãn trục ngang ít hơn, không xoay.
- Finance › Tổng quan: biểu đồ nhỏ trong ô NAV có trục dọc bắt đầu từ 0 để thấy thay đổi theo đúng tỷ lệ.

## 3.14.3 – 03/12/2026
- Rounds › OR: sửa lỗi không tải được lịch mổ.
  - Ngày trong tiêu đề email đọc được nhiều kiểu hơn: "NGÀY 03.12.2026" như cũ và thêm "Ngày 3/12/2026", "NGAY 03-12-26", có dấu cách quanh dấu phân cách; không có chữ "ngày" thì lấy ngày đầu tiên trong tiêu đề. Ngày sai (31/02) bị bỏ.
  - Nhận cả file Excel cũ `.xls`, không chỉ `.xlsx`.
  - Khi không có email cho ngày đó, hiện danh sách email lịch mổ tìm thấy trong 7 ngày và ngày đọc được từ mỗi tiêu đề, để biết vì sao.
  - Sửa lỗi từ 3.14.0: khi tải hai ngày cùng lúc, thông báo lỗi của một ngày có thể bị ghi vào phần đã bị thay và không hiện ra; nút Reload nay tải lần lượt Tomorrow rồi Today, không tải trùng một ngày.

## 3.14.2 – 01/12/2026
- Rounds: bỏ dùng chung khóa Groq với app Vascular Flow (repo `vascular-patient-manage` đã bị xóa). Khi mở, Rounds xóa bản khóa cũ ở localStorage `groq_api_key` (có thể là khóa đã thu hồi); khóa của Rounds giữ nguyên.

## 3.14.1 – 01/12/2026
- Rounds › OR › Statistics: thêm biểu đồ (SVG vẽ tay, không thêm thư viện, dùng được khi ngoại tuyến), chạm vào cột/ô để xem chi tiết.
  - Năm: cột chồng số ca mạch máu từng tháng theo mức phức tạp (Major / Intermediate / Minor, cùng một tông màu đậm → nhạt), và bảng nhiệt nhóm × tháng (mỗi nhóm một dải 12 ô, cùng thang màu).
  - Tháng: cột chồng số ca theo thứ trong tuần.
  - Dòng tổng có so sánh với kỳ trước (▲/▼). Kỳ đang chạy so với cùng thời điểm của kỳ trước; bỏ qua khi kỳ trước chưa đủ dữ liệu.

## 3.14.0 – 01/12/2026
- Rounds › OR: hai tab con **Schedule** và **Statistics** thay cho Today / Tomorrow.
  - Schedule: Tomorrow ở trên, Today ở dưới trên cùng một trang; dòng tiêu đề mỗi ngày có số ca mạch máu / tim; một nút Reload from Gmail tải cả hai ngày. Bỏ thẻ tổng kết theo ngày.
  - Statistics: theo **tháng** hoặc **năm** (‹ › để chuyển kỳ): tổng ca mạch máu, số ngày mổ, số ca theo nhóm (Major / Intermediate / Minor), ca tim tính riêng; chế độ năm có thêm số ca mạch máu từng tháng.
  - Mỗi ngày chỉ lưu **số ca theo nhóm** trên máy (localStorage `trieusnote_ttba_orstats`), không tên, không chẩn đoán. Số liệu được ghi mỗi khi tải lịch; nút **Load … from Gmail** tải bù các ngày còn thiếu của tháng/năm đang xem (chỉ đọc, email mới nhất của mỗi ngày; nhóm theo từ khóa hoặc kết quả AI đã có).

## 3.13.1 – 01/12/2026
- Rounds › Utilities: bỏ nút Copy (dòng tiếng Việt) ở Heparin IV và PAD staging; chỉ hiện kết quả.
- Rounds › Settings: mỗi phần (AI · Groq, Speech recognition, OR schedule → Google Calendar, Data) là một khối thu gọn, dòng tiêu đề có tóm tắt trạng thái. Ô số ngày tự xóa và nút xóa tất cả chuyển vào Data.
- Rounds › Records: chạm giữ thẻ bệnh nhân để xóa (có hỏi xác nhận).
- Finance: bỏ nút "Cập nhật & phân tích lại" (Thị trường), "Phân tích lại toàn bộ" (Điều chỉnh chiến thuật) và "Rà soát danh mục" (Việc cần làm); nút ↻ cạnh tên app làm hết các việc này. Rà soát danh mục nay luôn hiện và tự tính lại.

## 3.13.0 – 01/12/2026

Theo bản review hiệu năng:
- **Dùng được khi mạng yếu hoặc mất mạng:** có service worker (`sw.js`). Trang luôn lấy bản mới khi có mạng; khi mất mạng thì mở bản đã lưu. Áp dụng cho trang chủ, Rounds, Finance, Notes, Procedures. Phần cần mạng như Supabase, AI, Gmail, giá trực tiếp vẫn cần mạng.
- **Finance mở lại gần như tức thì:**
  - vẽ ngay từ giá và số liệu vĩ mô lưu lần trước, rồi tự cập nhật khi tải xong;
  - khi đã đăng nhập: hiện ngay danh mục lưu trên máy ("Đang đồng bộ…"), **khóa lưu** cho tới khi tài khoản trả lời, rồi thay bằng bản trên tài khoản;
  - không kết nối được tài khoản thì chỉ xem ("Ngoại tuyến · chỉ xem"), không bao giờ ghi bản cũ đè lên tài khoản;
  - bản lưu danh mục trên máy bị xóa khi đăng xuất.
- **Rounds đồng bộ tăng dần:** mỗi lần mở lại app chỉ tải danh sách mã + thời điểm sửa, rồi tải riêng các ca đã đổi ở máy khác, thay vì tải lại mọi ca. Thư viện đăng nhập Google tải lúc rảnh, không lúc mở app.
- **Procedures:** dữ liệu tách khỏi trang. Trang còn ~80 KB thay vì 5,9 MB. Danh mục (4,4 MB) tải khi mở; nội dung quy trình (1,5 MB) chỉ tải khi mở quy trình đầu tiên. Cả hai được trình duyệt giữ lại cho tới khi dữ liệu đổi.
- Thư viện từ CDN tải ở chế độ CORS (`crossorigin`) để lưu được cho chế độ ngoại tuyến.

## 3.12.0 – 01/12/2026

Rounds, giao diện iPhone (theo bản review):
- **Thanh tab chuyển xuống đáy màn hình**, có biểu tượng, vùng chạm cao 54px: Ward · OR · Records · Utilities · Settings.
- **Ward:**
  - mỗi bệnh nhân có nút **⋯** ở cuối dòng, mở cùng khung với chạm giữ (sửa tên/tuổi/giới, Discharge, Archive, Delete). Delete được đẩy xa hơn khỏi Archive;
  - giường trống gom thành một dòng số giường cuối mỗi dãy ("Empty 2 3"), chạm số để mở giường.
- **Trang giường:**
  - **thanh lệnh cố định ở đáy** (ô gõ tự giãn, 🎤, Go), luôn trong tầm tay, không phải cuộn xuống;
  - lệnh gõ dở không mất khi app tự đồng bộ;
  - các mục tóm tắt còn trống vẫn hiện nhưng chỉ chiếm một dòng mỗi mục.

## 3.11.1 – 01/12/2026

Đợt sửa nhỏ theo bản review giao diện và hiệu năng:
- **Finance mở nhanh hơn:**
  - Monte Carlo (thẻ so sánh khẩu vị, dự phóng, điểm hòa) chỉ chạy khi mở tab Chiến lược, không chạy lúc khởi động;
  - điểm hòa dùng ít đường mô phỏng hơn (nhanh hơn khoảng 2,5 lần, sai số vẫn dưới 0,5%/năm);
  - giá PNJ tải song song với file giá; hai truy vấn Supabase chạy cùng lúc;
  - các file dữ liệu dùng lại bản trong cache của trình duyệt khi máy chủ chưa đổi (nút ↻ vẫn luôn lấy bản mới nhất);
  - tin tức tải sau khi trang đã hiện.
- **Mọi trang:** thư viện Chart.js và Supabase không còn chặn hiển thị trang.
- **Trên điện thoại:**
  - ô nhập chữ 16px nên iPhone không tự phóng to khi chạm (Finance, Notes, đăng nhập);
  - ô chỉ số Tổng quan 1 cột khi màn hình hẹp;
  - bảng rộng có bóng ở mép báo còn cuộn được; bảng Cơ cấu tài sản ẩn cột giá trị;
  - hàng nút mục con mờ dần ở mép phải.
- **Rounds:** dòng nhắc đăng nhập Google chỉ hiện ở tab OR (ở các tab khác đã có viền đỏ của biểu tượng G).

## 3.11.0 – 01/12/2026

- **Rounds › tab OR gọn hơn:**
  - thẻ **tổng kết** ở đầu: tổng số ca mạch máu, chia theo nhóm (Major / Intermediate / Minor, có thanh độ dài); ca phẫu thuật tim đếm riêng, không tính; chạm một nhóm để cuộn tới;
  - ca được **nhóm theo bệnh lý và mức độ phức tạp**: Aortic – open, Aortic – EVAR / TEVAR, Carotid & supra-aortic, PAD – open, Acute ischemia & trauma, Vascular tumor & malformation, PAD – endovascular, Deep vein & DVT, Amputation & debridement, Other vascular, Dialysis access, Varicose veins; phẫu thuật tim gom vào một khối thu gọn ở cuối;
  - mỗi ca chỉ còn **họ tên · tuổi, phòng mổ/thứ tự, tên phẫu thuật tiếng Anh**; chạm vào ca để xem chẩn đoán tiếng Anh và bản tiếng Việt gốc;
  - AI Groq phân nhóm; lịch đã lưu từ bản cũ được phân nhóm lại tự động khi mở tab; không có khóa AI thì phân nhóm theo từ khóa.
- **Rounds › tab Utilities mới:** máy tính **Heparin IV** và **PAD staging** (Fontaine / Rutherford / WIfI) dùng không cần bệnh nhân, có nút Copy dòng tiếng Việt. Trong hồ sơ ca vẫn có tab Heparin và nút Staging như cũ.
- **Finance › nút ↻ cạnh "Quản lý tài chính":** tải lại giá vàng, vĩ mô, tin tức, giá quỹ/cổ phiếu rồi tính lại toàn bộ (chu kỳ, vàng VN, tín hiệu chiến thuật, việc cần làm, rà soát danh mục), sau đó hiện bảng **"Bức tranh mới"**: giá vàng, giai đoạn chu kỳ, điều chỉnh chiến thuật đề xuất, việc cần làm trước hết, thời điểm dữ liệu, kèm link tới từng phần; nhắc khi dữ liệu cũ hoặc nhận định vĩ mô (Claude viết tay) đã quá 35 ngày.
- Sửa: ô nhập và bảng aPTT của Heparin tràn khỏi thẻ trên iPhone.

## 3.10.1 – 30/11/2026

- **Mọi bệnh nhân đều nằm giường:**
  - bỏ mục "Without a bed" và các nút "+ Case without a bed", "Sample case";
  - ca không giường còn sót (kể cả ca đồng bộ từ máy khác) tự chuyển vào Archive; ca mẫu (dữ liệu giả) bị xóa.
- **Sửa sơ đồ phòng mà bỏ giường đang có bệnh nhân thì bị chặn:** app báo lỗi, ghi rõ phòng, giường và tên bệnh nhân, và không lưu. Cần Archive hoặc Discharge bệnh nhân trước, rồi mới bỏ giường.

## 3.10.0 – 30/11/2026

- **Tab Records chỉ chứa bệnh nhân đã xuất viện hoặc đã lưu trữ**, mới nhất ở trên:
  - bộ lọc **All / Discharged / Archived** (kèm số lượng) và ô **tìm theo tên hoặc thẻ** (gõ không dấu cũng được);
  - ca đã xuất viện mà vẫn nằm giường có viền xanh bên trái.
- Ca **chưa có giường** và hai nút "+ Case without a bed", "Sample case" chuyển sang cuối màn **Ward**.
- **Khung chạm giữ bệnh nhân** có thêm **Discharge** và **Archive (free the bed)**: lưu trữ thì giường trống ngay, bệnh nhân sang Records. Vẫn có Delete patient.
- Nút quay lại ở trang ca: về giường nếu đang nằm giường, về Records nếu đã xuất viện / lưu trữ, về Ward nếu chưa có giường.

## 3.9.3 – 30/11/2026

- **Sửa lỗi Dx (chẩn đoán) vẫn hiện tiếng Việt ở tab OR:** mẫu JSON gửi Groq thiếu khai báo trường `dx_en` là bắt buộc, nên Groq ở chế độ strict từ chối và app lặng lẽ dùng bản tiếng Việt.
  - Lịch đã lưu trên máy mà thiếu tiếng Anh giờ được AI dịch lại tự động khi mở tab OR, không cần đọc lại Gmail.
  - Nếu AI lỗi, tab OR hiện thông báo lý do thay vì im lặng.
- **Tên bệnh nhân:**
  - nhận cột họ tên linh hoạt hơn ("HỌ VÀ TÊN", "Họ tên BN", "TÊN BỆNH NHÂN", "HỌ & TÊN", tiêu đề xuống dòng…), cũng như cột tuổi / năm sinh;
  - lịch lưu từ bản cũ (chưa có tên) có nhắc bấm Reload from Gmail;
  - nếu file không có cột tên, app hiện danh sách tiêu đề cột để báo lại.

## 3.9.2 – 30/11/2026

- **Tab OR** trình bày lại cho đều:
  - mỗi phòng mổ có tiêu đề riêng và số ca;
  - mỗi ca có ô số thứ tự cố định ("1 of 3"), rồi **họ tên · tuổi**, dòng **Dx** (chẩn đoán) và dòng **Op** (phẫu thuật), cuối cùng là thẻ nhóm.
- **Chẩn đoán và phẫu thuật bằng tiếng Anh chuẩn chuyên ngành** do AI viết, ví dụ "Symptomatic left internal carotid artery stenosis (80%)" / "Left carotid endarterectomy". Chạm vào ca để xem bản gốc tiếng Việt.
- **Đọc thêm cột họ tên và tuổi / năm sinh** từ file lịch mổ (năm sinh được đổi ra tuổi):
  - họ tên chỉ hiện trên máy này, không gửi cho AI (bị ẩn trước khi gửi);
  - sự kiện Google Calendar vẫn không có tên.

## 3.9.1 – 30/11/2026

- Khung chạm giữ bệnh nhân (màn Ward) có thêm nút **Delete patient**: hỏi xác nhận rồi xóa hẳn ca bệnh, kể cả trên Supabase nếu đã đồng bộ; giường trở thành giường trống. Dùng khi thử nghiệm.

## 3.9.0 – 30/11/2026

- **Nhận dạng giọng nói bằng Groq Whisper** (mặc định khi đã có khóa Groq; đổi được ở Settings › Speech recognition):
  - ghi âm, bấm Stop thì gửi cho model `whisper-large-v3` (tiếng Việt) và nhận chữ sau khoảng 1–3 giây;
  - danh sách thuật ngữ mạch máu và **từ điển cá nhân** được dùng để Whisper viết đúng thuật ngữ ngay từ đầu;
  - âm thanh được gửi tới Groq nên **không đọc họ tên bệnh nhân**;
  - vẫn chọn được nhận dạng của iPhone (hiện chữ ngay khi nói).
- **Sửa lỗi:** chữ đọc bằng nút 🎤 ở ô lệnh, ô sơ đồ phòng và từng mục bệnh án bị chèn **hai lần** khi bấm dừng.
- Màn hình không còn bị treo ở bước giữ sáng màn hình khi bắt đầu ghi âm.
- **Chạm giữ một bệnh nhân** trên màn Ward (máy tính: chuột phải) để sửa nhanh họ tên, tuổi, giới — tên được gõ ở đây chứ không đọc.
- **Thẻ bệnh nền bằng tiếng Anh chuyên ngành**, ví dụ "Tăng huyết áp" → "Hypertension", "Rung nhĩ" → "Atrial fibrillation", "Rối loạn lipid máu" → "Dyslipidemia":
  - dữ liệu cũ được đổi tự động bằng từ điển khoảng 35 bệnh nền thường gặp;
  - từ lạ do AI dịch một lần rồi nhớ trên máy;
  - lệnh giọng nói giờ trả bệnh nền bằng tiếng Anh.

## 3.8.0 – 30/11/2026

- **Màn Ward gọn lại:**
  - mỗi giường là **một dòng**: số giường trong vòng tròn, họ tên, tuổi/giới, các thẻ trên một dòng;
  - bên phải là số việc cần làm ☐, số lưu ý ⚠ và nhãn DC khi đã xuất viện; giường trống chỉ một dòng nhạt;
  - trên màn rộng, hai dãy của một phòng nằm cạnh nhau.
  - Hết lỗi chữ / thẻ bị cắt và trang tràn ngang trên iPhone.
- **Mở một bệnh nhân = tờ tóm tắt bệnh án:**
  - đầu tờ: họ tên, giới · tuổi · cân nặng · eGFR, các thẻ, việc cần làm và lưu ý;
  - sau đó lần lượt các mục của mẫu (lý do vào viện, bệnh sử, tiền sử, khám, chỉ số mạch máu, cận lâm sàng, chẩn đoán, điều trị, tình trạng, hướng tiếp); **mục chưa có thì để dòng trống**;
  - các đoạn đã đọc mà chưa sắp xếp hiện riêng ở cuối;
  - chạm vào một mục để sửa; nút **🎤 Command ↓** nhảy xuống ô lệnh giọng nói.

## 3.7.1 – 30/11/2026

- Rounds › Settings:
  - nút **Get a free key ↗** mở thẳng trang console.groq.com/keys;
  - hướng dẫn 5 bước lấy khóa Groq miễn phí, tự mở khi chưa có khóa: đăng nhập, Create API Key, Copy, dán và Test key, bật Zero Data Retention;
  - thông báo thiếu khóa trên màn Ward chỉ tới hướng dẫn này.

## 3.7.0 – 30/11/2026

- Lịch mổ dùng **AI (Groq)** để đọc thông minh hơn quy tắc từ khóa:
  - **phân nhóm chuyên khoa** cho từng ca (mạch vành, van, u tim, động mạch cảnh, động mạch chủ, động mạch ngoại biên, tĩnh mạch, đường vào chạy thận, khác);
  - **dịch tên phẫu thuật sang tiếng Anh** chuẩn cho sự kiện Google Calendar, thay cho cách ghép từng cụm từ hay ra "[translation unverified]".
- Áp dụng cho cả nút ⟳ Add to Google Calendar và tab OR. Tab OR hiện thêm tên tiếng Anh dưới mỗi ca và ghi "grouped and translated by AI".
- Chỉ gửi chẩn đoán và tên phẫu thuật; không đọc cột họ tên, và tên nếu lọt vẫn bị ẩn. Kết quả lưu trên máy nên ca trùng tên không gọi AI lại.
- Không có khóa Groq hoặc AI lỗi (hết lượt miễn phí, mất mạng…) thì tự dùng quy tắc cũ; lịch vẫn tạo bình thường.

## 3.6.1 – 30/11/2026

- Rounds dùng chung khóa Groq với app Vascular Flow (`vascular-patient-manage`, cùng tên miền theodore-ng.github.io): Rounds chưa có khóa thì tự lấy khóa đã nhập trong Vascular Flow trên cùng trình duyệt; lưu khóa trong Rounds cũng cập nhật cho Vascular Flow.

## 3.6.0 – 30/11/2026

- Rounds: **thay Claude bằng Groq (miễn phí)**, theo cách repo `vascular-patient-manage` đang dùng.
  - Gọi thẳng API Groq từ trình duyệt; model mặc định GPT-OSS 120B, có thể chọn GPT-OSS 20B.
  - Đầu ra JSON theo đúng mẫu (strict). Áp dụng cho cả tóm tắt bệnh án, lệnh ở giường và sơ đồ phòng.
  - Settings có ô **Groq API key** (tạo miễn phí ở console.groq.com). Khóa Claude cũ trên máy bị xóa khi mở bản này.
  - Biểu tượng trạng thái đổi thành **AI**.
- **Họ tên bệnh nhân không còn gửi đi**:
  - trước khi gửi, app thay tên bệnh nhân đang nằm và tên mới được nói trong câu lệnh bằng `[TÊN]`, `[TÊN MỚI]`, `[TÊN 2]`…;
  - khi nhận kết quả, app điền lại tên thật ngay trên máy;
  - bản tóm tắt bệnh án thay tên bằng `[ẩn]`.
- Thông báo lỗi riêng cho giới hạn của gói miễn phí (token mỗi phút, số lần gọi mỗi ngày). Bỏ dòng ước tính chi phí; giờ chỉ hiện số token.

## 3.5.2 – 30/11/2026

- Trang chủ: thứ tự app **Rounds → Finance → Notes → Procedure Catalog**, mỗi app chỉ một dòng mô tả ngắn (dài quá thì cắt bằng "…").
- Tái cấu trúc đợt 3: chú thích và docstring tiếng Anh trong Finance (`app.js`, `plan.js`, `macro.js`, `taa.js`, `invest.js`, `tabs.js`, `index.html`), các script cập nhật dữ liệu, build Procedures, kiểm thử parity và harness. Workflow GitHub Actions đổi tên thành "Update market data", commit tự động ghi "Update prices …". Giao diện tiếng Việt của Finance / Procedures giữ nguyên.
- Mô tả repo trên GitHub (About) đổi từ app vàng cũ sang Trieu's Note.

## 3.5.1 – 30/11/2026

Tái cấu trúc đợt 2: mã nguồn Rounds, phần dùng chung (`core.js`, `config.js`, `style.css`, trang chủ), Notes và `supabase/schema.sql` dùng chú thích và định danh tiếng Anh. Ví dụ đổi tên định danh: `bnOf` → `patientOf`, `renderRooms` → `renderLayout`; class CSS `.bn-*` → `.pt-*` / `.lbl` / `.frow`. Giao diện và dữ liệu không đổi.

## 3.5.0 – 30/11/2026

Tái cấu trúc mã nguồn sang tên tiếng Anh (đợt 1: cấu trúc thư mục và đường dẫn).

- **Đổi đường dẫn** (không có trang chuyển hướng; lối tắt / bookmark cũ cần tạo lại):
  - Rounds: `…/ttba/` → **`…/rounds/`**;
  - Procedure Catalog: `…/ky-thuat/` → **`…/procedures/`**.
- File: `ttba.js` / `ttba.css` / `orsched.js` → `rounds.js` / `rounds.css` / `orschedule.js`; `scripts/ky_thuat/` → `scripts/procedures/` (`byt2procs.py` → `moh2procs.py`, `byt_map.json` → `moh_map.json`).
- Route trong Rounds sang tiếng Anh: `#settings`, `#records`, `#or`, `#layout`, `#bed/<phòng>/<giường>`, `#case/<id>/record|review|heparin|export`.
- Mới: `scripts/procedures/build_all.py` dựng lại Procedure Catalog bằng một lệnh từ tài liệu nguồn ở `sources/procedures/` (cạnh repo, không lên GitHub). Bản dựng lại khớp từng byte với bản cũ.
- Dữ liệu đã lưu không đổi: localStorage, bảng Supabase `ttba_cases` và các khóa dữ liệu giữ tên cũ, nên không mất ca bệnh, phòng hay cài đặt (cùng tên miền). Riêng đăng nhập Google và kết quả kiểm tra khóa Claude lưu theo phiên trình duyệt, nên sau khi cập nhật cần đăng nhập Google lại một lần.

## 3.4.1 – 30/11/2026

- Đổi tên app **Case Summary → Rounds** (app giờ chủ yếu để đi buồng: bệnh nhân theo phòng/giường, lịch mổ, tóm tắt bệnh án). Đường dẫn `…/ttba/` giữ nguyên.
- Trạng thái Claude / Google thành **biểu tượng kiểu icon app** nằm cùng hàng tên app: viền xanh là đang hoạt động, viền đỏ là chưa (chạm để vào Settings / đăng nhập Google).
- Nút cập nhật lịch mổ lên Google Calendar chuyển từ đầu trang vào **tab OR** ("⟳ Add to Google Calendar"), kết quả hiện ngay dưới nút.

## 3.4.0 – 30/11/2026

- Case Summary chia thành **4 tab**: **Ward** (sơ đồ phòng/giường) · **OR** (lịch mổ) · **Records** (ca chưa có giường, lưu trữ, ca mẫu) · **Settings**. Trang giường, trang ca và sơ đồ phòng có nút quay lại thay cho thanh tab.
- **Tab OR**: lịch mổ **hôm nay / ngày mai** đọc từ email "lịch mổ" trong Gmail (khoa Pt tim):
  - nhóm theo phòng mổ, ghi thứ tự ca trong phòng;
  - mỗi ca có tên phẫu thuật, chẩn đoán và thẻ phân nhóm; không có tên bệnh nhân;
  - lưu trên máy 7 ngày.
- Nút cập nhật lịch mổ vào Google Calendar thành biểu tượng **⟳** cạnh Claude / Google ở đầu trang. Kết quả hiện trong khung nhỏ; biểu tượng xoay khi đang chạy, xanh khi xong, đỏ khi lỗi.
- **Sơ đồ phòng** (Edit ward layout):
  - phòng chỉ còn số (bỏ tên); mỗi phòng 1–2 dãy giường, đánh số liên tục; trên màn Ward mỗi dãy hiện thành một hàng giường;
  - sửa tay (số giường từng dãy, ↑ đổi thứ tự) hoặc **nói/gõ tự nhiên**, vd "Phòng 201 đến 205, mỗi phòng 6 giường chia 2 dãy", "Bỏ phòng 204, đưa 205 lên đầu";
  - Claude điền vào bảng, dòng thay đổi được tô, kiểm tra rồi bấm Save.

## 3.3.0 – 30/11/2026

- Case Summary thành **quản lý bệnh nhân theo phòng / giường**:
  - **Phòng:** nhập số phòng, tên phòng, số giường (**Edit rooms**). Danh sách phòng đồng bộ qua Supabase cùng các ca.
  - **Màn chính:** mỗi phòng là một khối thu gọn, bên trong là lưới giường. Giường trống ghi "Empty". Giường có bệnh nhân hiện họ tên, tuổi/giới, các thẻ (Xuất viện, phân độ PAD, ĐTĐ, BMV đã can thiệp, bệnh nền khác, suy thận), việc cần làm và lưu ý.
  - **Trang giường:** nói hoặc gõ lệnh tự nhiên, Claude hiểu thành các thay đổi:
    - bệnh nhân mới;
    - đổi bệnh nhân (bệnh nhân cũ vào lưu trữ);
    - xuất viện (gắn thẻ);
    - bổ sung bệnh nền / thông tin hành chính;
    - thông tin chuyên môn đưa vào bệnh án;
    - việc cần làm, lưu ý.
  - Mọi thay đổi hiện để xem và sửa trước khi bấm **Apply**. Lệnh ở giường gửi cả họ tên cho Claude (người dùng chọn); bản tóm tắt bệnh án vẫn không gửi họ tên.
  - Ngay trên trang giường còn có: đánh dấu xong việc cần làm, xóa lưu ý, Xuất viện / hoàn tác, Lưu trữ, mở bệnh án đầy đủ.
  - **Lưu trữ:** bệnh nhân đã thay hoặc đã cho ra khỏi giường. Bệnh nhân đang nằm giường không bị tự xóa sau N ngày.
- **Biểu tượng trạng thái Claude / Google** ở đầu trang: xanh ✓ khi đang hoạt động, vàng/đỏ kèm thông báo cần bổ sung gì. Chạm biểu tượng Google để đăng nhập; đăng nhập được giữ trong 1 giờ.

## 3.2.1 – 28/11/2026

- Case Summary: gắn sẵn Google OAuth Client ID cho nút Update OR schedule. Mọi máy dùng được ngay, không cần dán Client ID ở Settings; vẫn đổi được trong Settings nếu cần.

## 3.2.0 – 28/11/2026

- Case Summary: nút **Update OR schedule → Calendar** ở danh sách ca. Nút này thay GitHub Action tự chạy của repo `operation-schedule`.
  - Mỗi lần bấm, app làm như bản Python cũ:
    - đăng nhập Google;
    - đọc các email "lịch mổ" có file .xlsx trong N ngày gần nhất, chưa gắn nhãn `schedule-processed`;
    - lọc các ca "Pt tim";
    - tạo một sự kiện cả ngày cho mỗi ngày mổ, rồi gắn nhãn email đã xử lý.
  - Định dạng sự kiện giống hệt bản Python (đã so trên file mẫu) và không có tên bệnh nhân. File Excel chỉ được đọc trong trình duyệt.
  - Cài đặt một lần ở **Settings › OR schedule**: Google OAuth Client ID (loại Web application), Calendar ID, số ngày tìm lại.

## 3.1.1 – 28/11/2026

- Tóm tắt bệnh án: **giao diện chuyển sang tiếng Anh** (tên app: Case Summary).
  - Đổi sang tiếng Anh: nút, nhãn, thông báo, tab, thông tin người bệnh, thẻ, bảng phân độ PAD, Heparin, Cài đặt.
  - Vẫn tiếng Việt: bản tóm tắt bệnh án, bản xuất Word, các dòng chèn vào bản tóm tắt (Phân độ, Heparin), prompt gửi Claude và nhận dạng giọng nói.

## 3.1.0 – 28/11/2026

- **Gộp Heparin IV Calc. vào Tóm tắt bệnh án, xóa mục `heparin/`**.
  - Mỗi ca có tab mới **Heparin**, mặc định phác đồ **VTE**: bolus 80 UI/kg, truyền 18 UI/kg/giờ, aPTT đích 60–100 giây (Dager 2018).
    - Cân nặng lấy từ thông tin người bệnh; nhập lượng heparin trong túi và thể tích pha (mặc định 25.000 UI / 50 mL).
    - Liều khởi đầu và chỉnh liều theo aPTT tính ngay khi nhập, kèm bảng xử trí 5 mức.
    - **Chèn vào Phương pháp điều trị** hoặc **Chép** y lệnh.
  - Các phác đồ còn lại của app cũ (NMCT ST chênh lên + rt-PA, NMCT không ST chênh lên / ĐTN không ổn định, PCI theo ACT) chuyển vào mục **Nâng cao**.
  - Logic giữ nguyên, chuyển sang `ttba/heparin.js`: parity với TypeScript gốc 14.644 ca OK.
- **Thông tin người bệnh** ở đầu mỗi ca: họ tên, tuổi, giới, phòng, cân nặng; bệnh nền đái tháo đường, bệnh mạch vành mạn đã can thiệp (PCI/CABG); creatinin → eGFR (CKD-EPI 2021) và phân độ G1–G5.
  - **Họ tên không gửi cho Claude.** Trước khi gửi, app cảnh báo nếu đoạn ghi có đọc họ tên.
  - Khi sắp xếp, Claude điền sẵn đái tháo đường, BMV đã can thiệp và creatinin nếu có đọc; app chỉ bật, không tắt lựa chọn của bác sĩ.
- **Thẻ ở danh sách ca**: Họ tên · tuổi · phòng, trạng thái, và các thẻ:
  - phân độ PAD (Fontaine · Rutherford · WIfI);
  - Đái tháo đường;
  - BMV mạn đã can thiệp;
  - Suy thận Gx · eGFR (khi eGFR < 60).
- Dùng "phòng" thay "giường" ở mọi nơi.

## 3.0.0 – 28/11/2026

- **Gộp PAD Classification vào Tóm tắt bệnh án, xóa mục `pad/`** (đổi cấu trúc app → major).
  - Tab Duyệt, mục **Chỉ số mạch máu**: nút **Phân độ** mở bảng tính tiếng Việt. Nhập:
    - chân, triệu chứng nặng nhất (không triệu chứng / đau cách hồi / đau khi nghỉ / loét–hoại tử);
    - quãng đường đi không đau, thảm lăn, mức mất mô, W và fI;
    - ABI, áp lực cổ chân, áp lực ngón, TcPO₂.
  - Kết quả tính ngay: Fontaine, Rutherford, và WIfI (khi đau khi nghỉ hoặc mất mô: giai đoạn, nguy cơ cắt cụt 1 năm, lợi ích tái thông), kèm lưu ý lâm sàng.
  - **Chèn vào mục** ghi một dòng "- Phân độ (chân …): …" (thay dòng Phân độ cũ nếu có). Dữ liệu nhập được nhớ theo ca và đồng bộ cùng ca.
  - Logic giữ nguyên, chuyển sang `ttba/pad.js`: 47 test Python pass, parity JS ↔ Python 24.487 ca OK.
  - Đường dẫn cũ `/pad/` không còn.

## 2.12.1 – 28/11/2026

- Bỏ tên tài khoản khỏi chú thích trong `config.js` (thay bằng ví dụ chung).

## 2.12.0 – 28/11/2026

- Tóm tắt bệnh án: **đồng bộ ca bệnh qua Supabase** khi đã đăng nhập Trieu's Note (bảng `ttba_cases`, mỗi người chỉ đọc/ghi được ca của mình nhờ RLS).
  - Máy vẫn giữ một bản trong localStorage, nên ghi và sửa được khi mất mạng; có mạng lại thì tự đồng bộ, và đồng bộ lại khi mở lại app.
  - Ca sửa sau cùng được giữ; ca xóa ở máy này cũng bị xóa ở máy khác.
  - Khóa API Claude và cài đặt chỉ lưu trên từng máy, không lên Supabase. Ca mẫu không được đồng bộ.
  - Tự xóa ca sau N ngày áp dụng cho cả Supabase.
  - Chưa đăng nhập thì app chạy như trước (chỉ trên máy).
  - Cần chạy phần SQL `ttba_cases` mới trong `supabase/schema.sql` một lần.
- Nút **Xóa ca** cho từng ca (trước chỉ có Xóa tất cả).

## 2.11.1 – 28/11/2026

- Tóm tắt bệnh án: nút **Xem ca mẫu (bệnh nhân giả)** ở danh sách ca. Nút tạo sẵn một ca giả (nam 68 tuổi, CLTI chân phải, đặt stent động mạch đùi nông) gồm 7 đoạn ghi và bản đã sắp xếp: có mục trống, chỗ cần kiểm tra, thuật ngữ đã chuẩn hóa. Dùng để xem cấu trúc giao diện mà không cần khóa API, không gọi Claude. Có thể xóa như ca thường.

## 2.11.0 – 28/11/2026

- Mục mới **Tóm tắt bệnh án** (`ttba/`, tiếng Việt, làm cho iPhone):
  - **Ghi**: đọc từng đoạn bằng nhận dạng giọng nói tiếng Việt của Safari (hoặc gõ / micro bàn phím), chọn chủ đề cho đoạn (Bệnh sử, Tiền sử, Khám, Mạch máu, CLS…), nút ghi lớn ở vùng ngón cái, giữ màn hình sáng khi ghi.
  - **Sắp xếp**: Claude (mặc định Opus 5.5, khóa API người dùng dán, chỉ lưu trên máy) chuẩn hóa thuật ngữ theo từ điển cá nhân và xếp vào mẫu chung 13 mục (có mục Chỉ số mạch máu), trả JSON theo schema; đánh dấu chỗ cần kiểm tra (số liệu, liều, ICD-10 gợi ý).
  - **Duyệt**: mục trống nền vàng, nói thẳng vào từng mục, ghi thêm đoạn rồi sắp xếp bổ sung (giữ phần đã sửa); ước tính chi phí mỗi lần.
  - **Xuất**: chép toàn bộ để dán vào phần mềm bệnh viện, tải Word (.doc), chia sẻ qua iOS.
  - Dữ liệu chỉ lưu trên máy, tự xóa ca sau 30 ngày (đổi được); nhắc và quét thông tin định danh trước khi gửi.
- Trang chủ: thẻ **Case Summary**; cập nhật mô tả thẻ Procedure Catalog (bộ mã 7603, giá TT39/TT13, quy trình Bộ Y tế 2025).

## 2.10.0 – 27/11/2026

- Procedure Catalog: **quy trình Bộ Y tế 2025 là bản chính.** Lấy từ *Hướng dẫn quy trình kỹ thuật về Tuần hoàn* Tập 1.1 (QĐ 3675/QĐ-BYT) và Tập 2.1 (QĐ 3676/QĐ-BYT):
  - 11 quy trình Chợ Rẫy có bản Bộ Y tế tương đương (stent eo ĐMC, stent graft, stent ĐM thận, nong/stent ĐM chi, ABI, laser, sóng RF, lưới lọc TM chủ, nong TM ngoại biên): hiện bản Bộ Y tế, bản Chợ Rẫy thành tab **"BV Chợ Rẫy (bổ sung)"**.
  - 2 quy trình chỉ có bản Bộ Y tế liên quan (stent ĐM cảnh, tiêu sợi huyết tại chỗ): giữ Chợ Rẫy, thêm tab "Bộ Y tế (liên quan)".
  - Thêm 21 quy trình mạch máu chỉ có ở Bộ Y tế (chụp ĐMC/ĐM chi, stent mạch ngoại vi, dù bảo vệ, triệt đốt giao cảm ĐM thận, can thiệp đường vào chạy thận, các kỹ thuật hỗ trợ stent graft, phá mảng vôi bằng sóng xung kích, keo sinh học, siêu âm Doppler mạch, PWV, TBI, PPG, thông số huyết động TM, bơm hơi dẫn lưu phù bạch huyết).
  - 28 quy trình chưa có bản Bộ Y tế đọc được (phẫu thuật, điện quang can thiệp) vẫn dùng bản Chợ Rẫy.
- Danh sách quy trình (62 mục) có nhãn nguồn; trang đọc có dòng nguồn kèm link PDF; Văn bản tham chiếu thêm mục QĐ 3675/3676.

## 2.9.5 – 27/11/2026

- Procedure Catalog: giá hiện hành ghi theo **TP Đà Nẵng** (cơ sở công lập thuộc thành phố, vd BV Đà Nẵng: NQ 96/2026/NQ-HĐND ngày 31/7/2026; trước đó NQ 68/2024, NQ 22/2024), bệnh viện thuộc Bộ (vd Chợ Rẫy) chỉ còn là ví dụ phụ. 41 quy trình PT mạch máu ghi rõ là tài liệu tham khảo chuyên môn của BV Chợ Rẫy.

## 2.9.4 – 27/11/2026

- Procedure Catalog: cột QĐ phê duyệt (QĐ 466, 24, 130, 423, 1035, 1410, 473) ghi rõ là quyết định của Sở Y tế Đà Nẵng (tab Mã & QĐ và Văn bản tham chiếu).

## 2.9.3 – 27/11/2026

- Procedure Catalog: ghi rõ **giá hiện hành theo từng bệnh viện** (từ 2025 không còn bảng giá BHYT chung; theo TT21/2024 Bộ Y tế ra quyết định giá riêng cho bệnh viện trực thuộc). Ví dụ BV Chợ Rẫy: QĐ 3222/QĐ-BYT (01/11/2024), rồi QĐ 3024/QĐ-BYT (thanh toán từ 01/10/2026). Cập nhật ở phần Giải thích của từng kỹ thuật và Văn bản tham chiếu (mục TT15/2018), có link nguồn.

## 2.9.2 – 27/11/2026

- Procedure Catalog: dòng thống kê ở trang đầu chỉ còn tổng số kỹ thuật và số chuyên khoa.

## 2.9.1 – 27/11/2026

- Procedure Catalog: bỏ câu giới thiệu và hàng gợi ý tìm nhanh ("Thử: …") ở trang đầu cho gọn; còn dòng thống kê và phần Tham khảo.

## 2.9.0 – 27/11/2026

- Procedure Catalog **làm lại giao diện**, tra cứu là phần chính:
  - Đầu trang gọn: tên ngắn "Danh mục kỹ thuật"; chỉ ô tìm kiếm + bộ lọc dính trên cùng (trước cả khối cao 168px); điện thoại: bộ lọc một hàng cuộn ngang.
  - Bộ lọc mới **Chuyên khoa** (28 chương, xếp theo số La Mã), dùng cùng Tất cả / Phẫu thuật / Thủ thuật.
  - Trang đầu: lời dẫn, gợi ý tìm nhanh (catheter, stent, suy tĩnh mạch…), thống kê một dòng; **Tham khảo** ở dưới gồm Quy trình kỹ thuật khoa và Văn bản tham chiếu (văn bản chuyển sang trang đọc riêng `#van-ban`).
  - Thẻ kết quả: tab to hơn (cao 40px), chữ thường; tên tab "Mã & QĐ"; chuyên khoa viết thường; nhãn xuống dòng dưới tên khi hẹp; điện thoại mờ mép phải thanh tab khi còn tab bị khuất.
  - Trang đọc quy trình có mục lục nhảy tới từng phần (Đại cương, Chỉ định, … Các bước tiến hành).
  - Trợ năng: tab theo chuẩn ARIA (aria-controls, tabpanel, phím mũi tên / Home / End); phím `/` để nhảy vào ô tìm; nút "Chép mã" trả lại đúng chữ sau khi chép.

## 2.8.2 – 27/11/2026

- Procedure Catalog: bố cục tab dễ đọc hơn.
  - **Giá**: hai giá chính hiện to (Có BHYT · TT13, Không BHYT · TT37/2018); ghi chú thanh toán chia mục có vạch màu (điều kiện / tính riêng / đã gồm); giá cũ (TT39, TT15, TTLT 37/2015) gom thành một dòng "để đối chiếu".
  - **Mã & quyết định**: nhóm Mã (3 ô mã, nút Chép mã) · Quyết định · Phân nhóm & số thứ tự (gộp STT thành một dòng); nhãn chữ thường thay chữ in hoa.
  - **Ghi chú**: gộp các ghi chú trùng nhau giữa TT13, TT39, TT15, TT37/2018, mỗi ghi chú có thẻ văn bản nguồn.

## 2.8.1 – 27/11/2026

- Procedure Catalog: **phạm vi BHYT chi trả** trên từng kỹ thuật. Nhãn trên thẻ: **BHYT** (có giá BHYT TT13) hoặc **BHYT có điều kiện** (64 kỹ thuật có ghi chú "không thanh toán…", "chỉ áp dụng với người bệnh ngoại trú"…). Đầu tab Giá có khối BHYT tách ghi chú TT13 (thiếu thì lấy TT39) thành: điều kiện thanh toán / cách tính; **chưa gồm trong giá, tính riêng** (thuốc, vật tư… BHYT trả nếu thuộc danh mục quỹ thanh toán); đã gồm trong giá.
- Cả 9.190 kỹ thuật trong file đều có giá BHYT; "chưa bao gồm" nghĩa là khoản đó tính riêng, không phải BHYT không trả.

## 2.8.0 – 27/11/2026

- Procedure Catalog chuyển sang **danh mục tương đương mới** (bộ mã QĐ 7603/QĐ-BYT, giá TT39/2018 sửa bởi TT13/2019): 9.190 kỹ thuật (trước 8.924), không còn dòng "đã hủy".
  - Tab **Giá**: tên trong danh mục giá; giá TT13 (BHYT 2019), TT39, TT15 (2018), TTLT 37/2015 có lương, TT37/2018 (không BHYT). Bỏ giá TT02/2017.
  - Tab **Mã & quyết định**: QĐ phê duyệt (QĐ 466, 24, 130, 423, 1035, 1410, 473), chuyên khoa TT39, QĐ tương đương cũ, STT TT39/TT15/TT37. Tab **Ghi chú**: TT13, PL4 TT13, TT39, PL4 TT39/lý do sửa đổi, TT15, TT37/2018.
  - **Giải thích** và **Văn bản tham chiếu**: thêm QĐ 7603, TT39/2018 + TT13/2019, TTLT 37/2015; bỏ mục TT02.
- **Sửa lỗi ghi nhãn**: từ 2.1.1 hai cột "TT37 có lương / không lương" được ghi là TT37/2018; thực ra là hai mức giá BHYT của TTLT 37/2015. TT37/2018 (khung giá không BHYT) nay là cột riêng.
- `build.py` đọc cột theo tên tiêu đề thay vì vị trí.

## 2.7.1 – 27/11/2026

- Procedure Catalog: thẻ kết quả có **thanh tab nhỏ** thay cho nút "Chi tiết" (cảm hứng từ trang Pokédex): **Giá** (tương đương TT15, giá TT15 / TT37 có lương / TT37 không lương / TT02) · **Mã & quyết định** · **Ghi chú** (chỉ khi có) · **Giải thích** (theo văn bản) · **Quy trình** (chỉ khi có quy trình của khoa). Mặc định thu gọn; bấm tab để mở, bấm lại để đóng.

## 2.7.0 – 23/11/2026

- **Notes** (mục Ghi chú) và **trang chủ** chuyển sang tiếng Anh (nút, thư mục Notes / Archive / Trash, thông báo, ngày giờ, thẻ các mục). Quản lý tài chính, Danh mục kỹ thuật giữ tiếng Việt.
- **+ GitHub**: dán link repo GitHub → ghi chú gồm Info (tác giả, ngôn ngữ, giấy phép, sao/fork, issue, bản phát hành, ngày), Summary (mô tả + đoạn mở đầu README, các mục README) và Review theo quy tắc (phổ biến, độ hoạt động, giấy phép, tài liệu, phát hành → Worth trying / Usable, check further / Use with caution), cuối có mục "My notes". Dán lại cùng repo thì cập nhật số liệu, giữ nguyên "My notes". Lấy dữ liệu công khai qua GitHub API (60 lần/giờ), không dùng AI.
- **Empty Trash**: nút xóa vĩnh viễn mọi ghi chú trong thùng rác (hỏi xác nhận).
- Bỏ nút **Nhập file** (nhập .md / sao lưu .json) cho gọn; còn nút Paste và Export backup.

## 2.6.2 – 23/11/2026

- Ghi chú: thêm cách lấy ghi chú từ iPhone không cần phím tắt:
  - Nút **Nhập file** nhận file **Markdown (.md)**, chọn được nhiều file một lần (vd Notes › Export as Markdown): mỗi file một ghi chú, dòng đầu thành tiêu đề, ngày theo file, nhãn #iPhone; nhập lại không trùng. Vẫn nhận file sao lưu .json.
  - Nút **Dán** cạnh Mới: tạo ghi chú từ chữ vừa sao chép (vd chọn hết chữ trong Notes › Copy).
- Bỏ khối hướng dẫn tạo phím tắt trong trang (phức tạp). Địa chỉ `#import&body=…` cho phím tắt vẫn hoạt động.

## 2.6.1 – 23/11/2026

- Ghi chú: hướng dẫn tạo phím tắt lấy ghi chú từ iPhone chuyển sang tiếng Anh, dùng đúng tên tác vụ của iOS tiếng Anh (Show in Share Sheet, Make Markdown from Rich Text, URL Encode, Text, Open URLs, Send a Copy); phím tắt đổi tên thành "Send to Trieu's Note".

## 2.6.0 – 23/11/2026

- Ghi chú: **lấy ghi chú từ app Ghi chú (Notes) trên iPhone**. Phím tắt "Gửi tới Trieu's Note" (hướng dẫn tạo ngay trong trang Ghi chú) gửi ghi chú đang mở qua Bảng chia sẻ: chuyển sang Markdown, mở `…/notes/#import&body=…` (nội dung nằm sau dấu #, không gửi lên máy chủ); app hỏi xác nhận, dòng đầu thành tiêu đề, gắn nhãn #iPhone; gửi lại cùng ghi chú không bị trùng. Chưa đăng nhập thì giữ ghi chú chờ, đăng nhập xong nhận tiếp.
- Nhập sao lưu nhận thêm file xuất hàng loạt từ phím tắt iPhone (`{title, body, created, modified, folder}`, mảng JSON hoặc nhiều đối tượng nối tiếp; file .json/.txt), gắn nhãn #iPhone + tên thư mục, mã cố định theo tiêu đề + ngày tạo nên nhập lại không trùng.

## 2.5.3 – 23/11/2026

- Điều chỉnh chiến thuật: nút **Xuất cho run.py** tải `webapp_plan.json` (tỷ trọng SAA, mục tiêu đã gồm TAA đang áp dụng, mức nghiêng thực tế sau ràng buộc, số vàng giữ lại, quy tắc bán vàng). Lưu file vào thư mục dự án (ngoài repo) để báo cáo `run.py` dùng cùng mục tiêu và lịch bán với web app.

## 2.5.2 – 23/11/2026

- Heparin › Safety notes: ngưỡng ngưng truyền 1 giờ lấy theo bảng chỉnh liều của chỉ định đang chọn (VTE: aPTT > 120 giây; STEMI/NSTEMI: > 90 giây). Bản gốc ghi "> mức trên của đích" (> 100 / > 70 giây), lệch với bảng.

## 2.5.1 – 23/11/2026

- Quản lý tài chính › Thực thi: gộp mục con "Giảm tỷ trọng vàng" vào **Việc cần làm** thành khối thu gọn (dòng tiêu đề tóm tắt "Đã bán x/y lượng · tháng này: …", mở ra là tiến độ, lịch bán, chỉnh quy tắc); tab Thực thi còn Việc cần làm · Giải ngân.

## 2.5.0 – 23/11/2026

- Mục mới **Heparin IV Calc.** (`heparin/`): liều heparin truyền tĩnh mạch theo cân nặng và chỉnh liều theo aPTT cho VTE, STEMI (rt-PA liều đầy đủ / phối hợp), NSTEMI/UA; PCI (theo dõi ACT) chỉ hiện khoảng liều bolus. Dung dịch pha tùy chọn (IU trong túi + mL dung môi), giới hạn liều tối đa, ngưng truyền 1 giờ khi aPTT quá cao, nút Copy Orders, bảng hướng dẫn và 12 tài liệu tham khảo (Dager 2018, ASHP). Chuyển từ repo riêng `heparin-web-app` (React/TypeScript) sang JavaScript, giao diện tiếng Anh theo theme Trieu's Note; logic khớp 100% bản TypeScript gốc (14.644 ca kiểm, `scripts/heparin/parity.py`).

## 2.4.0 – 23/11/2026

- Quản lý tài chính › Chiến lược: mục mới **Điều chỉnh chiến thuật (TAA)** với nút **Phân tích lại toàn bộ** (tải lại giá vàng, vĩ mô, lãi suất, dòng tiền, quỹ rồi tính lại mọi phân tích). Chấm điểm tín hiệu từng lớp tài sản: vàng (bảng yếu tố vàng VN + trạng thái đáy sau đỉnh), cổ phiếu lõi (dòng tiền, pha chu kỳ, phần bù rủi ro so với tiết kiệm), quỹ trái phiếu (lợi nhuận so với tiết kiệm, lợi suất Mỹ, pha chu kỳ), tiền mặt + tiết kiệm (lãi suất thực, rủi ro suy thoái, đình lạm) → đề xuất nghiêng tối đa ±5 điểm % quanh SAA, tổng nghiêng bằng 0, giữ ràng buộc IPS; so sánh lợi nhuận kỳ vọng và độ biến động trước–sau, số tiền cần chuyển mỗi tháng. Bấm **Áp dụng** mới đổi mục tiêu (lưu mức nghiêng, SAA vẫn tự cập nhật theo CME); **Bỏ điều chỉnh** để về SAA; nhắc phân tích lại sau 90 ngày hoặc khi tín hiệu đổi.

## 2.3.0 – 23/11/2026

- **Ghi chú** thành app ghi chú đầy đủ: thư mục Ghi chú / Lưu trữ / Thùng rác (kèm số lượng; thùng rác tự xóa hẳn sau 30 ngày, khôi phục hoặc xóa vĩnh viễn được), nhãn (gắn nhiều nhãn, lọc theo nhãn, gợi ý nhãn đã có), Markdown với chế độ Viết / Xem (tiêu đề, đậm, danh sách, bảng, link mở tab mới; HTML được lọc an toàn bằng DOMPurify), checklist `- [ ]` tick được ngay trong chế độ Xem, nhập sao lưu (chỉ thêm ghi chú chưa có).
- Supabase: bảng `notes` thêm cột `archived`, `deleted_at`, `tags`; SQL trong `supabase/schema.sql` chạy được cả khi chưa có bảng lẫn khi đã có.

## 2.2.0 – 23/11/2026

- Mục mới **PAD Classification** (`pad/`): phân loại bệnh động mạch chi dưới theo Fontaine, Rutherford, WIfI; chuyển từ repo riêng `pad-classification` (PyScript) sang JavaScript nên mở tức thì, giao diện tiếng Anh theo theme Trieu's Note, kết quả cập nhật ngay khi nhập. Logic khớp 100% bản Python gốc (24.487 ca kiểm, `scripts/pad/parity.py`); bản Python và 47 test gốc giữ ở `scripts/pad/`.

## 2.1.1 – 20/11/2026

- Mọi mục dùng chung logo Trieu's Note ở góc trên trái; bấm vào là về trang chủ (thay biểu tượng ô lưới).
- Danh mục kỹ thuật: bộ lọc chỉ còn Tất cả / Phẫu thuật / Thủ thuật (bỏ chọn chương, tuyến A–D, "Có quy trình KT"); thẻ kết quả chỉ hiện tên, mã, lĩnh vực, tuyến, phân độ; tên tương đương TT15, giá, nút xem quy trình và các thông tin khác nằm trong "Chi tiết".
- Danh mục kỹ thuật › Văn bản tham chiếu: mỗi văn bản có "Chi tiết" tóm tắt nội dung chính, ngày ký/hiệu lực, hiệu lực hiện nay (kiểm tra 20/11/2026: QĐ 4442/4883 đã bị QĐ 7435 thay thế; TT43/2013, TT21/2017 hết hiệu lực từ 18/10/2024; TT15/2018, TT02/2017 đã được thay thế) và link nguồn. Văn bản bị thay thế có thêm khối "Văn bản thay thế, sửa đổi": QĐ 7435; TT23/2024 và Thông tư sửa đổi năm 2026 (Phụ lục 01 dùng đến hết 31/12/2027, Phụ lục 02 từ 01/01/2028, mã theo chương TT43/TT21 vẫn là mã kỹ thuật, giữ phân loại TT50); TT39/2018 → TT22/2023 → TT21/2024 (giá BHYT); TT14/2019 → TT21/2023 → TT21/2024 (khung giá không BHYT). TT43 có tóm tắt 4 tuyến và nguyên tắc phân tuyến theo nguyên văn.
- Danh mục kỹ thuật › Chi tiết từng kỹ thuật: mục "Giải thích theo văn bản" cho chính dòng đó: ý nghĩa tuyến (TT43), phân loại và định mức nhân lực tối đa mỗi ca theo chuyên khoa (TT50 Phụ lục 1), giá nào áp dụng khi có/không có BHYT, tỷ lệ thanh toán khi làm kèm.
- README: thêm phần Danh mục kỹ thuật (tính năng, bảng hiệu lực dữ liệu, điểm chưa làm rõ).
- Còn chưa làm rõ: bảng giá BHYT hiện hành sau 01/01/2025; số hiệu Thông tư sửa đổi 2026; nguyên văn TT21/2023; văn bản thay thế QĐ 7435; quy tắc áp dụng cột TT37 có/không lương; một số ô định mức nhân lực TT50 (chi tiết trong README).

## 2.1.0 – 20/11/2026

- Mục mới **Danh mục kỹ thuật** (`ky-thuat/`): tra cứu danh mục kỹ thuật tương đương (QĐ 4442, 4883) và quy trình kỹ thuật khoa Phẫu thuật mạch máu, chuyển từ repo riêng `danh-muc-ky-thuat` vào Trieu's Note; đổi sang theme chung (nền giấy, chỉ giao diện sáng, tiêu đề Newsreader), có nút về trang chủ. Công cụ build ở `scripts/ky_thuat/`.

## 2.0.0 – 20/11/2026

- Đổi thành **Trieu's Note**: trang chủ dạng thẻ chứa các mục con, một tài khoản đăng nhập dùng chung. Repo đổi tên `gold-portfolio` → `trieus-note`.
- **Quản lý tài chính** chuyển vào `finance/` (giữ nguyên 5 tab và dữ liệu; nút về trang chủ cạnh tiêu đề).
- Mục mới **Ghi chú** (`notes/`): tạo, sửa tự lưu, tìm kiếm không dấu, ghim, xóa, xuất sao lưu; lưu Supabase (bảng `notes`) hoặc trong trình duyệt.

## 1.0.8 – 13/11/2026

- Tổng quan, ô NAV: dòng "Do:" tách thay đổi so với phiên trước theo nguyên nhân: vàng (giá mua SJC × số lượng giữ), lãi tiết kiệm, giao dịch & khác (bán/mua, nạp/rút trong ngày).
- Thị trường: nút "Cập nhật & phân tích lại" tải lại dữ liệu mới nhất (máy chủ cập nhật 4 lần/ngày, giá SJC trực tiếp) và tính lại mọi phân tích, kèm thời điểm của dữ liệu.

## 1.0.7 – 11/11/2026

- Cơ cấu tài sản: thêm biểu đồ tròn Mục tiêu (theo khẩu vị đang chọn) cạnh biểu đồ Hiện tại, cùng bảng màu; rê chuột hiện tỷ trọng %; giãn khoảng cách hai biểu đồ, bỏ dòng "Mục tiêu theo khẩu vị…" (đã có trong nhãn biểu đồ).
- Diễn biến giá trị danh mục: trục giá trị bắt đầu từ 0 để lớp dưới cùng (vàng) không bị cắt khỏi biểu đồ khi cơ cấu thay đổi.
- Sửa: trên Safari iPhone, cột Chi tiết trong Lịch sử giao dịch (và các ô có đoạn chữ dài) bị phóng to chữ do tính năng tự điều chỉnh cỡ chữ của Safari; tắt bằng `text-size-adjust: 100%`.

## 1.0.6 – 10/11/2026

- Tổng quan làm lại: 4 ô chỉ số (NAV kèm biểu đồ nhỏ 3M, Tăng trưởng tổng tài sản, Thu nhập thụ động ước tính hiện tại và khi đạt mục tiêu, Tiến độ giảm tỷ trọng vàng có thanh tiến độ và link lịch bán). Thẻ Cơ cấu tài sản so sánh hiện tại với mục tiêu của khẩu vị đang chọn, cột Lệch (điểm %) có thanh xanh/đỏ; trên điện thoại bảng xuống dưới biểu đồ, ẩn thanh lệch.

## 1.0.5 – 10/11/2026

- Tổng quan: bỏ ô "Vàng nắm giữ" và "Giá SJC mua vào / bán ra" (giá đã lên thanh tiêu đề); dòng Vàng trong Cơ cấu tài sản ghi kèm số lượng. Ô Lãi/lỗ lũy kế thành **Tăng trưởng tổng tài sản** (%/năm, CAGR của NAV từ ngày mua lô vàng ban đầu đến nay, đã loại tiền nạp/rút từ bên ngoài; dưới 1 năm thì hiện mức tăng cộng dồn, không năm hóa). Việc cần làm nhắc nhập ngày mua cho lô vàng ban đầu nếu thiếu.
- Favicon: thêm số phiên bản vào đường dẫn (trình duyệt giữ favicon cũ rất lâu), bản PNG 32px dự phòng và apple-touch-icon PNG 180px cho màn hình chính điện thoại.
- Phân bổ chiến lược: còn 2 khẩu vị. Bỏ Thận trọng và Tăng trưởng (kết quả gần Cân bằng). Thêm **Tăng trưởng mạnh** (λ=1): không quỹ khẩn cấp, cổ phiếu ≤ 80%, vệ tinh ≤ 30% bằng quỹ cổ phiếu tăng trưởng (kỳ vọng = cổ phiếu + 2%, biến động 25%, chỉnh trong Giả định CME). Giải ngân có mục quỹ tăng trưởng (top 3 năm, mỗi công ty một quỹ); Việc cần làm gợi ý mua quỹ theo đợt DCA; loại quỹ có thêm "Tăng trưởng (vệ tinh)". Ai đang chọn Thận trọng/Tăng trưởng được chuyển về Cân bằng.
- Việc cần làm: gợi ý giải ngân cụ thể cho tiền nhàn rỗi (tiền mặt vượt quỹ khẩn cấp, vd sau khi bán vàng) theo phân bổ chiến lược: mua ETF cổ phiếu lõi đợt DCA tháng này (kèm số CCQ, trừ phần đã mua trong tháng) → quỹ trái phiếu → gửi tiết kiệm bậc thang 3–6–12 tháng (chia ngân hàng theo hạn mức bảo hiểm 125 tr) → phần còn lại giữ kỳ hạn ngắn chờ các đợt sau; cảnh báo khi quỹ khẩn cấp thiếu.
- Kiểm định quá khứ: bỏ dòng tóm tắt "Từ 1 năm trước…" trên tiêu đề thẻ; cột Chênh lệch đưa lên ngay sau mốc thời gian.

## 1.0.4 – 09/11/2026

- Thanh tiêu đề: bỏ đơn vị "tr/lượng" cạnh giá vàng (đơn vị hiện trong chú thích khi rê chuột).

## 1.0.3 – 09/11/2026

- Thanh tiêu đề: giá vàng SJC mua/bán hôm nay kèm ▲ xanh / ▼ đỏ / ■ đứng giá so với phiên trước (thay dòng nguồn giá; nguồn và giờ cập nhật hiện khi rê chuột).
- Diễn biến giá trị danh mục: dòng giá trị hôm nay và tăng/giảm so với phiên trước, cùng kiểu mũi tên; ô NAV ở Tổng quan dùng cùng kiểu.

## 1.0.2 – 09/11/2026

- Sửa: biểu đồ Diễn biến giá trị danh mục và Lạm phát & sức mua cắt theo số ngày lịch (trước đây cắt theo số điểm dữ liệu nên 1Y kéo dài khoảng 16 tháng). Nhãn trục hiện năm khi xem từ 1Y trở lên.
- Đơn vị thời gian theo chuẩn quốc tế: M (tháng), Y (năm) thay cho T/N (T dễ nhầm tuần/tháng).

## 1.0.1 – 09/11/2026

- Đổi tên app thành **Quản lý tài chính**.
- Logo mới: nhân vật tròn đỏ cam há miệng đớp đồng xu vàng (ảnh pixel 24×24, giữ bảng màu cũ).

## 1.0.0 – 09/11/2026 (bản ổn định đầu tiên)

- **Tên mới:** Quản trị Vốn (Capital Management), logo ảnh pixel tôm hùm cầm đồng xu (`logo.svg`).
- **Cấu trúc theo quy trình quản lý danh mục CFA** (lập kế hoạch → thực thi → theo dõi và đánh giá), 5 tab:
  - Danh mục: Tổng quan (NAV, lãi/lỗ lũy kế, cơ cấu tài sản) · Nắm giữ & giao dịch · Hiệu quả (diễn biến giá trị, kiểm định quá khứ).
  - Thị trường: Tin tức · Vĩ mô & dòng tiền · Vàng Việt Nam.
  - Chiến lược: Phân bổ chiến lược (giả định CME, SAA theo khẩu vị rủi ro) · Dự phóng Monte Carlo.
  - Thực thi: Việc cần làm + rà soát danh mục · Giảm tỷ trọng vàng · Giải ngân.
  - Tài khoản: Người dùng & sao lưu · Giới thiệu.
- **Thuật ngữ:** Hiện trạng / Mục tiêu (thay Giữ nguyên / Theo dự án), khẩu vị rủi ro (thay hồ sơ), kiểm định quá khứ, dự phóng, kế hoạch giảm tỷ trọng vàng, NAV.
- Link cũ (#info, #assets, #me, #about) tự chuyển sang tab mới. Dữ liệu (`quyvang_v1`) giữ nguyên.

## Trước 1.0.0 (07–09/11/2026)

Các bản đánh số theo ngày (`?v=2026110xx`): quản lý vàng/tiền mặt/tiết kiệm/chứng khoán, đăng nhập Supabase, lộ trình bán vàng, tối ưu CFA, Monte Carlo, vĩ mô & dòng tiền, tin tức RSS, giao diện retro nền sáng, phân tích vàng Việt Nam (premium, chênh lệch mua–bán, vùng đáy), các khối thu gọn.
