// File: src/data/hdntVCMArticles.js
// Điều khoản HĐ Nguyên Tắc — Hợp đồng vận chuyển (Mới), theo mẫu "VC-HDNT T11.26" (bản 27/11/2026: 01 hóa đơn GTGT gồm 02 dòng) — 13 điều.
// Cấu trúc: { title, items } — item { text, sub } là khoản đánh số tự động (Điều.Khoản), sub giữ nguyên
// ký hiệu đầu dòng của file mẫu ("- ", "a) "...); item { plain } là đoạn văn không đánh số.

export const HDNT_VCM_ARTICLES = [
  { title: "ĐỐI TƯỢNG VÀ PHẠM VI", items: [
    { text: "Bên A thuê Bên B cung cấp dịch vụ vận chuyển bao gồm:", sub: [
      "- Cước vận chuyển quốc tế;",
      "- Dịch vụ logistics trong nước, bao gồm: giao nhận, vận chuyển, lưu kho, lưu bãi, các thủ tục giấy tờ khác và hỗ trợ thực hiện thủ tục hải quan đối với các lô hàng theo yêu cầu của Bên A, được thể hiện cụ thể tại từng Đơn đặt dịch vụ.",
    ] },
    { text: "Bên A là bên đứng tên nhập khẩu, chịu hoàn toàn trách nhiệm trước cơ quan nhà nước có thẩm quyền về việc lựa chọn nhà cung cấp; giá trị hàng hóa; xuất xứ; và tính chính xác, trung thực, hợp pháp của toàn bộ hồ sơ, chứng từ và nội dung khai báo hải quan, cũng như các nghĩa vụ thuế, phí và các nghĩa vụ tài chính khác theo quy định pháp luật." },
    { text: "Bên B không tham gia, không chịu trách nhiệm và không có nghĩa vụ liên quan đến giao dịch mua bán hàng hóa, hợp đồng ngoại thương, phương thức thanh toán và các thỏa thuận thương mại giữa Bên A và nhà cung cấp của Bên A." },
    { text: "Trường hợp cơ quan Hải quan hoặc cơ quan có thẩm quyền bác bỏ trị giá khai báo hoặc xử phạt vi phạm hành chính do sai lệch thông tin, hồ sơ, chứng từ hoặc nội dung khai báo, Bên A chịu toàn bộ trách nhiệm pháp lý, bao gồm nhưng không giới hạn: thuế truy thu, tiền phạt, tiền chậm nộp và mọi chi phí phát sinh có liên quan; kể cả trong trường hợp Bên B thực hiện khai báo trên cơ sở thông tin, chứng từ do Bên A cung cấp." },
    { text: "Dịch vụ của Bên B bao gồm: (i) vận chuyển quốc tế từ địa điểm nhận hàng tại nước ngoài đến cửa khẩu nhập khẩu đầu tiên tại Việt Nam; và (ii) dịch vụ logistics trong nước từ cửa khẩu nhập khẩu đầu tiên đến địa điểm giao hàng theo thỏa thuận, gồm hỗ trợ thủ tục hải quan, kiểm đếm, đóng gói, bốc xếp, nâng hạ, kho bãi, vận chuyển nội địa, giao hàng và các chi phí dịch vụ khác theo thỏa thuận (nếu có); không bao gồm các chi phí lưu kho, lưu bãi, lưu phương tiện hoặc các chi phí phát sinh do lỗi hoặc sự chậm trễ trong việc nhận hàng của Bên A." },
    { text: "Trường hợp cơ quan hải quan yêu cầu kiểm hóa thực tế hàng hóa, Bên B có quyền thu thêm phí kiểm hóa và các chi phí liên quan theo thực tế phát sinh. Các khoản phí này không bao gồm trong giá dịch vụ ban đầu và sẽ do Bên A thanh toán." },
  ] },
  { title: "PHÍ DỊCH VỤ, PHƯƠNG THỨC VÀ THỜI HẠN THANH TOÁN", items: [
    { text: "Phí dịch vụ:", sub: [
      "- Bên A thuê dịch vụ và Bên B cung cấp dịch vụ theo Hợp đồng này. Phí dịch vụ được Các Bên thỏa thuận cụ thể tại Đơn đặt dịch vụ do Bên A gửi cho Bên B thông qua fax, email hoặc các phương thức điện tử khác.",
      "- Đơn đặt dịch vụ được coi là có hiệu lực khi Bên B xác nhận chấp thuận thông qua email, tin nhắn hoặc hình thức điện tử tương đương. Trường hợp trong vòng 02 (hai) ngày làm việc kể từ ngày Bên B nhận được Đơn đặt dịch vụ gửi đến đúng địa chỉ email/fax được chỉ định tại Hợp đồng mà không có ý kiến phản hồi bằng văn bản thì được hiểu là Bên B đã chấp thuận toàn bộ nội dung của Đơn đặt dịch vụ đó. Email/fax gửi ngoài giờ làm việc được xem là nhận vào ngày làm việc tiếp theo.",
      "Giá trị dịch vụ được tạm tính theo từng Đơn đặt dịch vụ tại mỗi lần phát sinh. Trong quá trình thực hiện, nếu có phát sinh tăng hoặc giảm giá trị dịch vụ, hai Bên lập biên bản bàn giao, nghiệm thu và quyết toán làm căn cứ xác định giá trị dịch vụ thực tế. Bên B lập 01 (một) hóa đơn GTGT cho mỗi lô hàng, gồm 02 (hai) dòng: cước vận chuyển quốc tế và phí dịch vụ logistics trong nước, theo quy định tại khoản 2.4 Điều này.",
    ] },
    { text: "Phương thức thanh toán:", sub: [
      "- Hình thức thanh toán: Bên A thanh toán cho Bên B bằng hình thức chuyển khoản với giá trị thanh toán bằng 100% giá trị dịch vụ thực tế vào tài khoản do Bên B chỉ định.",
      "- Đồng tiền thanh toán: Việt Nam Đồng (VNĐ).",
    ] },
    { text: "Thời hạn thanh toán:", sub: [
      "Bên A có trách nhiệm thanh toán 100% giá trị dịch vụ cho Bên B sau khi Bên B triển khai dịch vụ theo Đơn đặt dịch vụ hoặc trước khi Bên B bàn giao hàng hóa cho Bên A.",
      "Việc nghiệm thu, quyết toán giá trị dịch vụ thực tế được thực hiện sau đó và làm căn cứ để Bên B lập hóa đơn GTGT theo quy định tại khoản 2.4 Điều này.",
    ] },
    { text: "Hóa đơn GTGT:", sub: [
      "Đối với mỗi lô hàng, Bên B lập 01 (một) hóa đơn GTGT gồm 02 (hai) dòng như sau:",
      "a) Dòng 1 – Cước vận chuyển quốc tế: Cước vận chuyển hàng hóa từ địa điểm nhận hàng tại nước ngoài đến cửa khẩu nhập khẩu đầu tiên tại Việt Nam, theo giá cước thỏa thuận tại Đơn đặt dịch vụ. Thuế GTGT: 0%",
      "b) Dòng 2 – Phí dịch vụ logistics trong nước: Phí các dịch vụ từ cửa khẩu nhập khẩu đầu tiên đến địa điểm giao hàng theo thỏa thuận của Các Bên, bao gồm hỗ trợ thủ tục hải quan, kiểm đếm, đóng gói, bốc xếp, nâng hạ, kho bãi và vận chuyển nội địa. Thuế GTGT: 8% (hoặc theo thuế suất hiện hành của nhà nước)",
      "Khi hàng hóa đến cửa khẩu nhập khẩu đầu tiên, Bên B gửi cho Bên A Thông báo cước vận chuyển quốc tế (Debit note) để Bên A khai báo trên tờ khai hải quan làm căn cứ tính thuế (trước thời điểm Bên A khai báo hải quan). Thông báo cước không có giá trị như hóa đơn. Tại thời điểm giao hàng, Các Bên ký biên bản bàn giao, nghiệm thu và quyết toán giá trị thực tế; Bên B xuất 01 (một) hóa đơn GTGT gồm cước vận chuyển quốc tế và phí dịch vụ logistics trong nước theo giá trị quyết toán thực tế tại biên bản này.",
    ] },
  ] },
  { title: "CUNG CẤP THÔNG TIN HÀNG HÓA", items: [
    { text: "Hàng hóa theo Hợp đồng này là hàng hóa xuất khẩu, nhập khẩu hoặc hàng hóa nội địa thông thường theo yêu cầu của Bên A." },
    { text: "Bên A có trách nhiệm cung cấp cho Bên B đầy đủ, chính xác và kịp thời các thông tin liên quan đến hàng hóa, bao gồm nhưng không giới hạn: giá cả, tên hàng, chủng loại, số lượng, trọng lượng, kích thước, xuất xứ, bao bì, ký mã hiệu và các thông tin cần thiết khác phục vụ cho việc giao nhận, vận chuyển và thực hiện thủ tục hải quan (nếu có)." },
    { text: "Mỗi lô hàng sau giao nhận phải có biên bản xác nhận số lượng hàng hóa, đơn vị tính (thùng, kiện hàng,…) có chữ ký của hai Bên. Bên B không chịu trách nhiệm đối với các sai sót, khiếm khuyết, thiệt hại phát sinh do việc Bên A và/hoặc nhà cung cấp của Bên A cung cấp thông tin không chính xác, bao bì không phù hợp hoặc ký mã hiệu không đúng quy định. Bên B chịu trách nhiệm đối với sai sót phát sinh do lỗi nghiệp vụ trực tiếp của Bên B trong phạm vi thực hiện dịch vụ, trừ trường hợp sai sót đó xuất phát từ thông tin, chứng từ do Bên A cung cấp không chính xác hoặc không đầy đủ." },
    { text: "Các thông tin về tên hàng, chủng loại, số lượng, trọng lượng, kích thước, tính năng, xuất xứ, thông số kỹ thuật, bao bì và ký mã hiệu hàng hóa phải phù hợp với điều kiện vận chuyển bằng phương tiện thông thường trong hoạt động giao nhận, vận chuyển quốc tế và nội địa. Bao bì và ký mã hiệu hàng hóa phải đáp ứng đầy đủ tiêu chuẩn xuất khẩu, nhập khẩu, bốc dỡ và vận chuyển theo quy định áp dụng cho vận chuyển quốc tế và nội địa." },
  ] },
  { title: "ĐỊA ĐIỂM, THỜI GIAN VÀ PHƯƠNG THỨC GIAO HÀNG", items: [
    { text: "Địa điểm và thời gian giao hàng:", sub: [
      "a) Địa điểm giao hàng:",
      "- Bên B giao hàng cho Bên A tại kho của Bên B hoặc tại địa điểm khác theo thỏa thuận tại Đơn đặt dịch vụ.",
      "- Trường hợp Bên A có yêu cầu thay đổi địa điểm nhận hàng, Bên A phải thông báo cho Bên B tối thiểu 24 (hai mươi bốn) giờ trước thời điểm giao hàng mà Bên B đã thông báo. Mọi chi phí phát sinh liên quan đến việc thay đổi địa điểm giao hàng (nếu có) do Bên A chịu.",
      "b) Thời gian giao hàng:",
      "- Thời gian giao hàng dự kiến là trong vòng 15 (mười lăm) ngày kể từ thời điểm hàng hóa đủ điều kiện vận chuyển, bao gồm: Bên B đã nhận đầy đủ hàng hóa từ nhà cung cấp của Bên A, hoàn tất thủ tục thông quan và hàng hóa được xếp lên phương tiện vận chuyển của Bên B, trừ trường hợp xảy ra sự kiện bất khả kháng.",
      "- Bên B có trách nhiệm thông báo cho Bên A về thời gian dự kiến bàn giao hàng hóa; chậm nhất 24 (hai mươi bốn) giờ trước thời điểm dự kiến giao hàng, Bên B thông báo để Bên A chuẩn bị các điều kiện cần thiết cho việc nhận hàng như mặt bằng, nhân sự, phương tiện nâng hạ (nếu có).",
      "- Trường hợp Bên A chưa chuẩn bị đầy đủ điều kiện nhận hàng dẫn đến chậm tiến độ giao hàng, Bên A chịu toàn bộ chi phí phát sinh, bao gồm nhưng không giới hạn: chi phí lưu xe, lưu bãi hoặc chi phí quay đầu hàng hóa theo thông báo của Bên B.",
      "- Bên B không có nghĩa vụ kiểm tra tính đầy đủ hoặc phù hợp của bao bì trước khi vận chuyển.",
    ] },
    { text: "Điều kiện giao hàng:", sub: [
      "a) Hàng hóa được giao cho Bên A khi đáp ứng đồng thời các điều kiện sau:",
      "- Bên B đã nhận đầy đủ hàng hóa từ nhà cung cấp của Bên A.",
      "- Trường hợp Bên B được Bên A ủy quyền thực hiện thủ tục hải quan nhập khẩu, Bên A đã hoàn thành đầy đủ nghĩa vụ nộp thuế và các khoản phải nộp vào ngân sách nhà nước theo quy định pháp luật.",
      "- Bên A đã hoàn thành đầy đủ nghĩa vụ thanh toán cho Bên B theo Hợp đồng này.",
      "b) Trường hợp Bên A chưa hoàn thành nghĩa vụ thanh toán, bao gồm nhưng không giới hạn: phí khai báo hải quan, kiểm đếm, nâng hạ, kho bãi, vận chuyển, giao hàng, lưu kho, lưu xe và các chi phí phát sinh khác (nếu có), Bên B có quyền tạm giữ hàng hóa cho đến khi Bên A hoàn tất toàn bộ nghĩa vụ tài chính.",
      "c) Nếu quá 45 (bốn mươi lăm) ngày kể từ ngày Bên B thông báo giao hàng mà Bên A vẫn không hoàn thành nghĩa vụ thanh toán hoặc chưa đáp ứng đầy đủ điều kiện nhận hàng, Bên B có quyền xử lý hàng hóa để thu hồi công nợ, đồng thời yêu cầu Bên A thanh toán phần nghĩa vụ tài chính còn thiếu và bồi thường thiệt hại (nếu có).",
    ] },
    { text: "Phương thức giao hàng:", sub: [
      "- Việc giao nhận hàng hóa được thực hiện trên cơ sở biên bản bàn giao, nghiệm thu và quyết toán giá trị thực tế, có chữ ký xác nhận của đại diện hợp pháp của hai Bên, làm căn cứ để Bên B lập và xuất hóa đơn GTGT cho Bên A theo quy định tại khoản 2.4 Điều 2 Hợp đồng này.",
      "- Bên A có trách nhiệm thông báo trước cho Bên B thông tin của người đại diện nhận hàng, bao gồm họ tên, giấy tờ tùy thân và thông tin liên hệ (nếu cần), trước thời điểm Bên B thực hiện việc bàn giao hàng hóa.",
    ] },
  ] },
  { title: "QUYỀN VÀ NGHĨA VỤ CỦA BÊN A", items: [
    { text: "Quyền của Bên A:", sub: [
      "a) Được quyền kiểm tra số lượng hàng hóa và tình trạng bao bì bên ngoài tại thời điểm nhận hàng.",
      "b) Được quyền yêu cầu Bên B giữ bí mật toàn bộ nội dung và thông tin liên quan đến Hợp đồng trong mọi trường hợp, trừ trường hợp phải cung cấp theo yêu cầu của cơ quan Nhà nước có thẩm quyền.",
      "c) Được yêu cầu Bên B cung cấp kịp thời các thông tin, chứng từ liên quan đến quá trình vận chuyển, lưu kho và giao hàng.",
      "d) Được yêu cầu Bên B bồi thường thiệt hại phát sinh nếu hàng hóa bị mất mát, hư hỏng do lỗi của Bên B.",
      "e) Được quyền giám sát, phối hợp trong quá trình giao nhận hàng hóa.",
      "f) Các quyền khác theo quy định của Hợp đồng và pháp luật.",
    ] },
    { text: "Nghĩa vụ của Bên A:", sub: [
      "a) Tạo điều kiện cần thiết để Bên B thực hiện việc giao hàng thuận lợi, nhanh chóng và đúng tiến độ theo thỏa thuận tại Hợp đồng.",
      "b) Cử nhân sự có đủ trách nhiệm, năng lực và thẩm quyền để thực hiện việc nhận hàng.",
      "c) Thực hiện đầy đủ và đúng các nghĩa vụ theo Hợp đồng này; trường hợp vi phạm, Bên A phải tự chịu trách nhiệm và bồi thường toàn bộ thiệt hại phát sinh do hành vi vi phạm của mình gây ra cho Bên B.",
      "d) Thanh toán đầy đủ, đúng hạn cho Bên B toàn bộ các khoản phí dịch vụ và các chi phí phát sinh khác (nếu có) theo đúng thời hạn quy định tại Hợp đồng.",
      "e) Trường hợp việc giao nhận hàng hóa bị quá hạn hoặc địa điểm nhận hàng bị thay đổi do lỗi của Bên A, dẫn đến phát sinh các chi phí vận chuyển, lưu kho, lưu bãi, bảo quản hàng hóa và các chi phí liên quan khác, Bên A phải chịu toàn bộ các chi phí phát sinh này.",
      "f) Hàng hóa được lưu giữ tại kho của Bên B tối đa 05 (năm) ngày, không bao gồm các ngày nghỉ lễ theo quy định của pháp luật, kể từ thời điểm hàng hóa về đến kho của Bên B tại Việt Nam. Quá thời hạn nêu trên, Bên B không chịu trách nhiệm liên quan đến chất lượng hàng hóa và các rủi ro khác phát sinh.",
      "Trong thời hạn 45 (bốn mươi lăm) ngày kể từ ngày hàng hóa được nhập kho của Bên B tại Việt Nam, nếu Bên A không đến nhận hàng hoặc không thanh toán đủ các khoản phí dịch vụ và chi phí phát sinh (nếu có), Bên B có quyền xử lý lô hàng (bao gồm nhưng không giới hạn: bán, tái xuất, tiêu hủy hoặc áp dụng biện pháp xử lý phù hợp khác) và thông báo cho Bên A.",
      "g) Bên A có trách nhiệm mua bảo hiểm hàng hóa cho đơn hàng và chịu mọi rủi ro liên quan đến hàng hóa theo quy định của pháp luật, trừ trường hợp Các Bên có thỏa thuận khác bằng văn bản.",
      "h) Bên A chịu mọi chi phí phát sinh hợp lý ngoài báo giá ban đầu, bao gồm nhưng không giới hạn: lưu container, lưu bãi, kiểm hóa,…",
      "i) Bên A có nghĩa vụ khai báo bằng văn bản và/hoặc qua email hoặc phương tiện điện tử hợp lệ khác về giá trị hàng hóa trước thời điểm Bên B tiếp nhận hàng hóa.",
      "Trường hợp Bên A cung cấp không đầy đủ hoặc cung cấp không chính xác giá trị hàng hóa theo yêu cầu của Bên B để phục vụ việc khai báo hải quan, Bên A chịu hoàn toàn trách nhiệm trước cơ quan nhà nước có thẩm quyền và có nghĩa vụ bồi hoàn, thanh toán cho Bên B toàn bộ thiệt hại, nghĩa vụ tài chính và chi phí phát sinh (bao gồm nhưng không giới hạn: thuế truy thu, tiền phạt, tiền chậm nộp và các chi phí liên quan).",
      "j) Thực hiện đúng các cam kết được ghi trong Hợp đồng.",
      "k) Các nghĩa vụ khác theo quy định của Hợp đồng và pháp luật.",
    ] },
  ] },
  { title: "QUYỀN VÀ NGHĨA VỤ CỦA BÊN B", items: [
    { text: "Quyền của Bên B:", sub: [
      "a) Yêu cầu Bên A thanh toán nghĩa vụ tài chính đầy đủ và đúng thời hạn theo quy định của Hợp đồng này.",
      "b) Yêu cầu Bên A nhận hàng, kiểm tra hàng hóa theo quy định của Hợp đồng này.",
      "c) Được quyền từ chối thực hiện hoặc tạm ngừng thực hiện dịch vụ trong trường hợp Bên A không thực hiện đúng nghĩa vụ thanh toán theo thỏa thuận (nếu có).",
      "d) Bên B có toàn quyền thuê hoặc sử dụng các bên thứ ba (bao gồm nhưng không giới hạn ở hãng vận chuyển, kho bãi, đại lý, nhà thầu phụ) để thực hiện một phần hoặc toàn bộ dịch vụ theo Hợp đồng này. Trong trường hợp đó, Bên B vẫn chịu trách nhiệm đối với Bên A trong phạm vi hợp lý theo Hợp đồng này và phù hợp với giới hạn trách nhiệm quy định tại Điều 7 Hợp đồng này.",
      "e) Các quyền khác theo quy định của Hợp đồng và pháp luật.",
    ] },
    { text: "Nghĩa vụ của Bên B:", sub: [
      "a) Kịp thời thông báo cho Bên A về các vấn đề liên quan đến việc thực hiện Hợp đồng, bao gồm nhưng không giới hạn: tình hình nhận hàng, chi phí phát sinh và các sự cố (nếu có).",
      "b) Giao hàng cho Bên A theo đúng số lượng hàng hóa và tình trạng bao bì bên ngoài được ghi nhận tại thời điểm Bên B nhận hàng từ nhà cung cấp của Bên A và/hoặc theo biên bản giao nhận, phù hợp với phạm vi dịch vụ đã thỏa thuận.",
      "c) Xuất hóa đơn giá trị gia tăng (GTGT) cho Bên A theo quy định tại khoản 2.4 Điều 2 Hợp đồng này và quy định của pháp luật về thuế.",
      "d) Trường hợp xảy ra mất mát, hư hỏng hàng hóa trong quá trình vận chuyển kể từ thời điểm Bên B nhận hàng từ nhà cung cấp của Bên A đến kho của Bên B tại Việt Nam mà do lỗi của Bên B, Bên B có trách nhiệm bồi thường cho Bên A theo chính sách đền bù của Bên B tại thời điểm phát sinh.",
      "Bên B không chịu trách nhiệm bồi thường đối với:",
      "- Thiệt hại, mất mát thuộc phạm vi bảo hiểm chi trả.",
      "- Hàng hóa bị thiếu hụt, hư hỏng do việc đóng gói từ nhà cung cấp của Bên A.",
      "- Thiệt hại phát sinh trên chặng đường từ kho của Bên B đến kho của Bên A sau khi Bên B đã hoàn thành việc giao hàng cho Bên A.",
      "Tổng mức bồi thường trách nhiệm sẽ do Các Bên thỏa thuận tại thời điểm phát sinh. Trong phạm vi khả năng, Bên B hỗ trợ Bên A liên hệ với nhà cung cấp để phối hợp giải quyết (nếu cần).",
      "e) Các quyền và nghĩa vụ khác theo quy định tại Hợp đồng và pháp luật.",
    ] },
  ] },
  { title: "TRÁCH NHIỆM VÀ GIỚI HẠN TRÁCH NHIỆM", items: [
    { text: "Bên B chịu trách nhiệm bồi thường đối với các thiệt hại trực tiếp phát sinh từ lỗi của mình trong quá trình cung cấp dịch vụ liên quan đến lô hàng." },
    { text: "Trong mọi trường hợp, mức bồi thường tối đa của Bên B được xác định theo Chính sách bồi thường của Bên B đang áp dụng tại thời điểm cung cấp dịch vụ và không vượt quá giá trị hàng hóa đã khai báo." },
    { text: "Trường hợp hàng hóa đã được mua bảo hiểm, Bên A có trách nhiệm ưu tiên thực hiện thủ tục yêu cầu doanh nghiệp bảo hiểm bồi thường. Trong phạm vi khoản tiền bảo hiểm đã chi trả, Bên B không phải bồi thường tương ứng. Bên B chỉ chịu trách nhiệm đối với phần thiệt hại thực tế còn lại (nếu có) phát sinh trực tiếp từ lỗi của mình và vẫn trong giới hạn trách nhiệm quy định tại Điều này. Bên A không được yêu cầu Bên B bồi thường đối với bất kỳ khoản thiệt hại nào đã được doanh nghiệp bảo hiểm chi trả, nhằm tránh việc một tổn thất được bồi thường nhiều lần." },
    { text: "Trong phạm vi pháp luật cho phép, Bên B không chịu trách nhiệm đối với các thiệt hại gián tiếp hoặc mang tính hệ quả, bao gồm nhưng không giới hạn ở: tổn thất kinh doanh, mất lợi nhuận, mất cơ hội kinh doanh, chi phí thu hồi hàng hoặc các khiếu nại phát sinh từ quan hệ giữa Bên A và bất kỳ bên thứ ba nào." },
    { text: "Giới hạn trách nhiệm nêu trên áp dụng đối với mọi căn cứ phát sinh trách nhiệm và không vượt quá giới hạn quy định tại Điều này, bất kể số lượng khiếu nại hoặc hình thức yêu cầu bồi thường." },
    { text: "Giới hạn trách nhiệm này không áp dụng trong trường hợp thiệt hại phát sinh từ lỗi cố ý hoặc lỗi nghiêm trọng của Bên B theo quy định pháp luật." },
    { text: "Các Bên thống nhất rằng giới hạn trách nhiệm nêu trên đã được xem xét trên cơ sở mức phí dịch vụ tương ứng; trường hợp Bên A yêu cầu mức trách nhiệm cao hơn, Các Bên có thể thỏa thuận điều chỉnh phí dịch vụ và/hoặc mua bảo hiểm bổ sung." },
  ] },
  { title: "HIỆU LỰC, GIA HẠN, CHUYỂN GIAO VÀ THANH LÝ HỢP ĐỒNG", items: [
    { text: "Hợp đồng có hiệu lực 01 (một) năm kể từ ngày ký kết Hợp đồng này." },
    { text: "Hợp đồng này sẽ tự động gia hạn nếu trong vòng 30 (ba mươi) ngày trước khi hết thời hạn nhưng không có bất kỳ thỏa thuận chấm dứt hoặc thay đổi nào được Các Bên xác nhận bằng văn bản. Hết thời hạn gia hạn Hợp đồng nêu trên, Các Bên thỏa thuận với nhau về việc gia hạn tiếp hoặc thay đổi, chấm dứt Hợp đồng." },
    { text: "Hợp đồng được tự động thanh lý khi Các Bên đã hoàn thành toàn bộ nghĩa vụ theo Hợp đồng này." },
    { text: "Không Bên nào được chuyển nhượng bất kỳ quyền và/hoặc nghĩa vụ nào tại Hợp đồng cho bất kỳ Bên thứ ba nào khác nếu không được sự đồng ý của Bên còn lại, trừ trường hợp việc chuyển nhượng là hệ quả của việc chia tách, hợp nhất, sáp nhập doanh nghiệp. Trong trường hợp một Bên chuyển giao quyền và nghĩa vụ cho Bên thứ ba theo trường hợp nêu trên, Bên có nghĩa vụ phải thực hiện nghĩa vụ của mình đối với Bên còn lại trước khi thực hiện việc chuyển giao Hợp đồng." },
    { text: "Không Bên nào được đơn phương chấm dứt Hợp đồng trước thời hạn, trừ các trường hợp sau:", sub: [
      "a) Một trong các Bên vi phạm nghiêm trọng nghĩa vụ trong Hợp đồng hoặc Các Bên có thỏa thuận chấm dứt Hợp đồng trước thời hạn.",
      "b) Hợp đồng không thể tiếp tục thực hiện vì sự kiện bất khả kháng quy định tại Điều 9 của Hợp đồng này.",
      "c) Khi một trong các Bên bị giải thể hoặc là đối tượng của thủ tục phá sản. Trong trường hợp này, công nợ được Các Bên ưu tiên quyết toán đầy đủ cho Bên còn lại.",
    ] },
    { text: "Một Bên có quyền đơn phương chấm dứt Hợp đồng ngay khi có căn cứ cho rằng Bên còn lại có hành vi làm giảm uy tín thương mại hoặc có hành vi gây xung đột đối với hoạt động kinh doanh bằng bất cứ phương tiện và hành động nào. Trong trường hợp Hợp đồng bị chấm dứt, Các Bên phải hoàn tất các nghĩa vụ của Hợp đồng trong thời gian chậm nhất là 10 (mười) ngày kể từ ngày Bên còn lại thông báo chấm dứt Hợp đồng." },
    { text: "Rủi ro đối với hàng hóa chỉ thuộc phạm vi trách nhiệm của Bên B trong thời gian Bên B trực tiếp quản lý hàng hóa theo phạm vi dịch vụ đã thỏa thuận; rủi ro chấm dứt khi hàng hóa được giao và ký nhận hợp lệ cho Bên A hoặc bên do Bên A chỉ định." },
  ] },
  { title: "SỰ KIỆN BẤT KHẢ KHÁNG", items: [
    { text: "Việc một trong hai Bên không thực hiện hoặc chậm thực hiện bất kỳ nghĩa vụ nào theo Hợp đồng này sẽ không bị coi là vi phạm Hợp đồng nếu việc không thực hiện hoặc chậm trễ đó xuất phát từ các sự kiện xảy ra ngoài khả năng kiểm soát hợp lý của Bên bị ảnh hưởng, không thể lường trước và không thể khắc phục mặc dù đã áp dụng mọi biện pháp cần thiết và khả năng cho phép (sau đây gọi là “Trường Hợp Bất Khả Kháng”)." },
    { text: "Trường Hợp Bất Khả Kháng bao gồm nhưng không giới hạn các trường hợp sau:", sub: [
      "- Thiên tai, hỏa hoạn, dịch bệnh, chiến tranh, bạo loạn, khủng bố, phiến loạn, khởi nghĩa, cấm vận.",
      "- Đình công trên diện rộng, bãi công hợp pháp, gián đoạn nghiêm trọng chuỗi cung ứng.",
      "- Việc vận chuyển bị gián đoạn hoặc chậm trễ do sự cố khách quan.",
      "- Sự can thiệp của cơ quan nhà nước có thẩm quyền, bao gồm nhưng không giới hạn ở việc ban hành chính sách, quyết định, chỉ thị ảnh hưởng trực tiếp đến việc thực hiện Hợp đồng; việc kiểm hóa, cấm vận, phong tỏa, kiểm soát đặc biệt của cơ quan hải quan đối với hàng hóa thuộc diện nghi vấn; dịch bệnh, ùn tắc cửa khẩu.",
      "- Các trường hợp bất khả kháng khác theo quy định của pháp luật Việt Nam.",
    ] },
    { text: "Bên gặp Trường Hợp Bất Khả Kháng có trách nhiệm thông báo bằng văn bản và/hoặc qua email hoặc phương tiện điện tử hợp pháp khác cho Bên còn lại trong thời gian sớm nhất có thể kể từ khi xảy ra sự kiện bất khả kháng, đồng thời cung cấp các tài liệu, bằng chứng hợp lý (nếu có) để chứng minh." },
    { text: "Trong thời gian xảy ra Trường Hợp Bất Khả Kháng, các nghĩa vụ của Bên bị ảnh hưởng sẽ được tạm hoãn tương ứng với mức độ ảnh hưởng của sự kiện bất khả kháng. Các Bên sẽ thiện chí trao đổi để tiếp tục thực hiện Hợp đồng ngay sau khi Trường Hợp Bất Khả Kháng chấm dứt." },
  ] },
  { title: "PHẠT HỢP ĐỒNG VÀ BỒI THƯỜNG THIỆT HẠI", items: [
    { text: "Các Bên cam kết thực hiện tất cả những điều khoản đã cam kết trong Hợp đồng này. Một trong các Bên vi phạm thỏa thuận gây thiệt hại cho Bên còn lại phải chịu trách nhiệm bồi thường thiệt hại xảy ra do hành vi vi phạm gây nên. Việc bồi thường thiệt hại được áp dụng trong phạm vi và giới hạn trách nhiệm đã được quy định tại Điều 7 của Hợp đồng này." },
    { text: "Trường hợp Bên A vi phạm nghĩa vụ thanh toán tại Điều 2 Hợp đồng này thì Bên A phải chịu lãi chậm thanh toán trên số tiền và số ngày chậm thanh toán theo lãi suất tiền gửi kỳ hạn 03 (ba) tháng của ngân hàng thương mại nơi Bên B mở tài khoản tại thời điểm phát sinh." },
    { text: "Trường hợp Bên B chậm giao hàng so với tiến độ do Các Bên thỏa thuận tại Hợp đồng và các Phụ lục kèm theo (nếu có) do lỗi của Bên B và không thuộc Trường Hợp Bất Khả Kháng, mức phạt chậm giao hàng (nếu có) sẽ được Các Bên thỏa thuận cụ thể bằng văn bản đối với từng lô hàng hoặc tại từng thời điểm phát sinh." },
    { text: "Trong quá trình thực hiện Hợp đồng này, nếu Bên nào có khó khăn, trở ngại thì phải báo cho Bên còn lại bằng văn bản hoặc thư điện tử (email, Zalo,…) trong vòng 10 (mười) ngày kể từ ngày có khó khăn, trở ngại đó." },
    { text: "Trường hợp Bên A đơn phương chấm dứt Hợp đồng trước thời hạn, Bên A chịu trách nhiệm bồi thường toàn bộ thiệt hại xảy ra (nếu có) đối với Bên B do việc đơn phương chấm dứt Hợp đồng trước thời hạn." },
    { text: "Trường hợp Bên B vi phạm các cam kết, nghĩa vụ cung cấp dịch vụ và giao hàng hóa theo Hợp đồng này do lỗi của Bên B và không thuộc Trường Hợp Bất Khả Kháng, Bên A có quyền áp dụng một hoặc một số biện pháp xử lý sau đây, phù hợp với mức độ vi phạm:", sub: [
      "a) Yêu cầu Bên B khắc phục vi phạm và/hoặc bồi thường thiệt hại theo quy định của Hợp đồng này.",
      "b) Tạm dừng thanh toán đối với phần nghĩa vụ thanh toán liên quan trực tiếp đến phần dịch vụ bị vi phạm, cho đến khi vi phạm được Bên B khắc phục hoặc Các Bên có thỏa thuận xử lý khác bằng văn bản.",
    ] },
    { text: "Trường hợp một trong các Bên không thực hiện, thực hiện không đúng hoặc không đầy đủ các nghĩa vụ theo Hợp đồng này và/hoặc quy định pháp luật, do lỗi của mình, gây thiệt hại cho Bên còn lại thì Bên vi phạm có trách nhiệm bồi thường thiệt hại theo phạm vi và mức giới hạn trách nhiệm đã được quy định tại Hợp đồng này. Bên bị thiệt hại có quyền khấu trừ khoản bồi thường thiệt hại đã được Các Bên xác nhận bằng văn bản hoặc theo quyết định có hiệu lực của cơ quan có thẩm quyền từ các khoản đã hoặc sẽ thanh toán, nếu có." },
  ] },
  { title: "BẢO MẬT THÔNG TIN", items: [
    { text: "Trong quá trình thực hiện Hợp đồng, Các Bên cùng cam kết thực hiện nghiêm túc những nội dung sau đây." },
    { text: "Các Bên nhất trí rằng tất cả các tài liệu, giấy tờ, thông tin trao đổi và thỏa thuận giữa Các Bên được xem là thuộc quyền sở hữu của Các Bên, là thông tin bảo mật và được Các Bên cam kết bảo mật tuyệt đối." },
    { text: "Các Bên cam kết chỉ sử dụng thông tin bảo mật cho các mục đích thực hiện Hợp đồng. Tất cả các thông tin bảo mật này sẽ được Các Bên xử lý và lưu hành ở cấp độ bảo mật cao nhất có thể, đồng thời cam kết bảo đảm Các Bên, nhân viên của Các Bên không tiết lộ thông tin bảo mật cho bất kỳ bên thứ ba nào khác." },
    { text: "Các nghĩa vụ bảo mật thông tin theo thỏa thuận này không áp dụng đối với các thông tin sau:", sub: [
      "a) Bên tiếp nhận thông tin đã sở hữu hoặc biết trước thông tin một cách hợp pháp trước khi nhận được từ Bên cung cấp thông tin.",
      "b) Tiết lộ thông tin bảo mật theo yêu cầu của cơ quan chức năng có đủ thẩm quyền.",
      "c) Tiết lộ khi có sự chấp thuận bằng văn bản của Bên có quyền sở hữu đối với thông tin bảo mật.",
    ] },
    { text: "Trường hợp một trong các Bên vi phạm quy định này, Bên còn lại có quyền đơn phương chấm dứt Hợp đồng mà không cần phải báo trước và yêu cầu Bên vi phạm bồi thường thiệt hại theo quy định của Hợp đồng này." },
  ] },
  { title: "GIẢI QUYẾT TRANH CHẤP", items: [
    { plain: "Mọi tranh chấp phát sinh trong quá trình thực hiện Hợp đồng được giải quyết trước hết qua thương lượng, hòa giải. Trong trường hợp không thể giải quyết các tranh chấp bằng biện pháp thương lượng, hòa giải, tranh chấp sẽ được đưa ra Tòa án có thẩm quyền giải quyết. Phán quyết của Tòa án là quyết định cuối cùng buộc hai Bên phải thực hiện. Mọi chi phí phát sinh trong quá trình tố tụng sẽ do bên thua kiện chịu." },
  ] },
  { title: "ĐIỀU KHOẢN THI HÀNH", items: [
    { text: "Các Bên cam kết những thông tin đã ghi trong Hợp đồng này là đúng sự thật và tự nguyện thỏa thuận giao kết Hợp đồng này." },
    { text: "Các Bên có trách nhiệm xuất trình các tài liệu, căn cứ chứng minh người đại diện của Các Bên có đủ thẩm quyền tham gia ký kết Hợp đồng này và cam kết về tính hợp lệ, hợp pháp của các tài liệu chứng minh đó." },
    { text: "Hợp đồng này chịu sự điều chỉnh của pháp luật nước Cộng hòa xã hội chủ nghĩa Việt Nam. Các vấn đề không được điều chỉnh bởi Hợp đồng này sẽ được giải quyết theo quy định của pháp luật." },
    { text: "Trong quá trình thực hiện Hợp đồng, nếu Bên nào có khó khăn, trở ngại thì phải báo cho Bên còn lại trong vòng 10 (mười) ngày kể từ ngày có khó khăn, trở ngại để cùng giải quyết." },
    { text: "Mọi sửa đổi, bổ sung, thông báo liên quan đến Hợp đồng này đều phải được lập bằng văn bản và có chữ ký của Các Bên. Các Phụ lục Hợp đồng hoặc hình thức khác tương đương với Phụ lục Hợp đồng (nếu có) là phần không tách rời của Hợp đồng này." },
    { text: "Hợp đồng này được lập thành 02 bản bằng tiếng Việt, mỗi Bên giữ 01 bản, có giá trị pháp lý như nhau và có hiệu lực kể từ ngày ký kết Hợp đồng." },
  ] },
];
