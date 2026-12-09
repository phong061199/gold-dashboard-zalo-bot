// Nguồn: baomoi.com — tiện ích giá vàng HTML tĩnh cho SJC và PNJ
const { parseAllRows, isValidNum } = require('./common/parseGoldTable');

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7',
};

const BAOMOI_SOURCES = {
  SJC: 'https://baomoi.com/tien-ich-gia-vang-sjc.epi',
  PNJ: 'https://baomoi.com/tien-ich-gia-vang-pnj.epi',
};

async function fetchSjc() {
  const url = BAOMOI_SOURCES.SJC;
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`SJC (baomoi): HTTP ${res.status}`);
  const html = await res.text();

  const rows = parseAllRows(html, 'SJC');
  if (!rows.length) throw new Error('SJC (baomoi): không tìm thấy dữ liệu bảng giá');

  // Dòng flagship: SJC 1L, 10L, 1KG
  const flagship = rows[0];
  if (!isValidNum(flagship.buy) || !isValidNum(flagship.sell)) {
    throw new Error('SJC (baomoi): giá chưa sẵn sàng hoặc đang cập nhật');
  }

  return {
    brand: 'SJC',
    buy: flagship.buy,
    sell: flagship.sell,
    updatedAt: Date.now(),
    typeLabel: flagship.name,
    items: rows.map((r) => ({
      name: r.name,
      buy: r.buy,
      sell: r.sell,
      spread: r.sell - r.buy,
      category: r.category,
      categoryName: r.categoryName,
      categoryShortName: r.categoryShortName,
      categoryIcon: r.categoryIcon,
      order: r.order,
    })),
  };
}

async function fetchPnj() {
  const url = BAOMOI_SOURCES.PNJ;
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`PNJ (baomoi): HTTP ${res.status}`);
  const html = await res.text();

  const rows = parseAllRows(html, 'PNJ');
  if (!rows.length) throw new Error('PNJ (baomoi): không tìm thấy dữ liệu bảng giá');

  // Lọc bớt các dòng trùng khu vực (HN, ĐN, MT, TN...) để bảng gọn gàng, chỉ giữ bản HCM và toàn bộ chủng loại
  const filtered = rows.filter((r) => {
    if (r.name.match(/PNJ (HN|ĐN|MT|TN|ĐNB|Hà Nội|Đà Nẵng)/i)) return false;
    if (r.name.match(/SJC (HN|ĐN|MT|TN|ĐNB|Hà Nội|Đà Nẵng)/i)) return false;
    return true;
  });

  // Flagship là PNJ HCM hoặc Nhẫn Trơn PNJ 999.9
  const flagship = filtered.find((r) => r.name.includes('Nhẫn Trơn') || r.name.includes('PNJ HCM')) || filtered[0];

  return {
    brand: 'PNJ',
    buy: flagship.buy,
    sell: flagship.sell,
    updatedAt: Date.now(),
    typeLabel: flagship.name,
    items: filtered.map((r) => ({
      name: r.name,
      buy: r.buy,
      sell: r.sell,
      spread: r.sell - r.buy,
      category: r.category,
      categoryName: r.categoryName,
      categoryShortName: r.categoryShortName,
      categoryIcon: r.categoryIcon,
      order: r.order,
    })),
  };
}

module.exports = { fetchSjc, fetchPnj };
