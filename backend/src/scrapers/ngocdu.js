// Nguồn: https://ngoccuanhabe.com/ — HTML tĩnh
const { parseAllRows, isValidNum } = require('./common/parseGoldTable');

const PAGE_URL = 'https://ngoccuanhabe.com/';
const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7',
};

// Website niêm yết giá theo CHỈ, nhân 10 để quy đổi đồng bộ ra LƯỢNG
const CHI_TO_LUONG = 10;

async function fetchNgocDu() {
  const res = await fetch(PAGE_URL, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Ngọc Của Nhà Bè: HTTP ${res.status}`);
  const html = await res.text();

  const rows = parseAllRows(html, 'Ngọc Của Nhà Bè');
  if (!rows.length) throw new Error('Ngọc Của Nhà Bè: không tìm thấy dòng giá');

  const items = rows.map((r) => {
    const buy = r.buy * CHI_TO_LUONG;
    const sell = r.sell * CHI_TO_LUONG;
    return {
      name: r.name,
      buy,
      sell,
      spread: sell > 0 && buy > 0 ? sell - buy : 0,
      category: r.category,
      categoryName: r.categoryName,
      categoryShortName: r.categoryShortName,
      categoryIcon: r.categoryIcon,
      order: r.order,
    };
  });

  const flagship = items.find((i) => i.name.includes('9999') || i.name.includes('Nhẫn')) || items[0];

  return {
    brand: 'Ngọc Của Nhà Bè',
    buy: flagship.buy,
    sell: flagship.sell,
    updatedAt: Date.now(),
    typeLabel: flagship.name,
    items,
  };
}

module.exports = { fetchNgocDu };
