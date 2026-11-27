// File: src/previews/HDNTVCMPreview.jsx
// HĐ Nguyên Tắc — khối "Hợp đồng vận chuyển (Mới)", dựng theo mẫu "VC-HDNT T11.26" (01 hóa đơn GTGT gồm 02 dòng).
import { SignatureBlock } from './SignatureBlock';
import { fmtDate } from '../helpers';
import { HDNT_VCM_ARTICLES } from '../data/hdntVCMArticles';
import { PartyBlockVCM } from './PartyBlockVCM';

const LEGAL_BASES = [
  'Căn cứ Bộ luật Dân sự năm 2015 và các văn bản hướng dẫn thi hành;',
  'Căn cứ Luật Doanh nghiệp năm 2020 và các văn bản hướng dẫn thi hành;',
  'Căn cứ Luật Thương mại năm 2005 và các văn bản hướng dẫn thi hành;',
  'Căn cứ Luật Hải quan năm 2014 và các văn bản hướng dẫn thi hành;',
  'Căn cứ Luật Thuế xuất khẩu, thuế nhập khẩu và các văn bản hướng dẫn thi hành;',
  'Căn cứ các quy định pháp luật khác có liên quan;',
  'Theo nhu cầu thực tế và khả năng của Các Bên.',
];

const justify = { textAlign: 'justify' };

export const HDNTVCMPreview = ({ c, seller, customer }) => {
  // BÊN A = BÊN THUÊ DỊCH VỤ = Khách hàng | BÊN B = BÊN CUNG CẤP DỊCH VỤ = Công ty bên bán
  const ben_A = customer || {}, ben_B = seller || {};
  return (
    <div className="contract-paper">
      <div className="text-center mb-5">
        <div className="font-bold text-sm">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
        <div className="font-bold text-sm">Độc lập - Tự do - Hạnh phúc</div>
        <div className="my-1">───────────</div>
        <div className="text-sm italic mt-3">Hà Nội, {fmtDate(c.date)}</div>
        <div className="text-base font-bold mt-3 uppercase">Hợp Đồng Nguyên Tắc</div>
        <div className="text-sm font-bold">(CUNG CẤP DỊCH VỤ LOGISTICS)</div>
        <div className="text-sm">Số: <strong>{c.contractId}</strong></div>
      </div>

      <div className="mb-4 text-sm italic" style={justify}>
        {LEGAL_BASES.map((t, i) => <div key={i}>- {t}</div>)}
      </div>

      <p className="mb-3 text-sm" style={justify}>
        Hôm nay, {fmtDate(c.date)}, tại văn phòng Bên B, chúng tôi gồm có:
      </p>

      <PartyBlockVCM heading="BÊN THUÊ DỊCH VỤ" side="BÊN A" p={ben_A} />
      <PartyBlockVCM heading="BÊN CUNG CẤP DỊCH VỤ" side="BÊN B" p={ben_B} />

      <p className="mb-1 text-sm" style={justify}>Bên A và Bên B sau đây được gọi riêng là “mỗi Bên” và gọi chung là “Các Bên”.</p>
      <p className="mb-4 text-sm" style={justify}>Sau khi thỏa thuận, Các Bên thống nhất ký kết Hợp đồng nguyên tắc cung cấp dịch vụ logistics (sau đây gọi là “Hợp đồng”) với các điều khoản và điều kiện như sau:</p>

      {HDNT_VCM_ARTICLES.map((article, ai) => {
        let n = 0; // số thứ tự khoản trong điều (bỏ qua đoạn văn không đánh số)
        return (
          <div key={ai} className="mb-3 text-sm">
            <div className="font-bold uppercase mb-1">Điều {ai + 1}. {article.title}</div>
            {article.items.map((it, ii) => {
              if (it.plain) return <div key={ii} className="mb-1.5" style={justify}>{it.plain}</div>;
              n += 1;
              return (
                <div key={ii} className="mb-1.5">
                  <div style={justify}><span className="font-semibold">{ai + 1}.{n}.</span> {it.text}</div>
                  {it.sub && it.sub.map((s, si) => (
                    <div key={si} className="mt-1" style={justify}>{s}</div>
                  ))}
                </div>
              );
            })}
          </div>
        );
      })}

      <SignatureBlock marginTop="40px" leftTitle="Bên thuê dịch vụ" rightTitle="Bên cung cấp dịch vụ" />
    </div>
  );
};
