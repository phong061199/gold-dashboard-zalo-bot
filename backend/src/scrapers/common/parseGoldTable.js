// Phân tích cú pháp và phân loại bảng giá vàng dùng chung cho các scraper.
const cheerio = require('cheerio');

// Định dạng giá tiền: 118.500.000 hoặc 118,500,000 hoặc 12.910.000
const PRICE_RE = /\d{1,3}(?:[.,]\d{3})+/;
const PRICE_RE_G = /\d{1,3}(?:[.,]\d{3})+/g;

const CATEGORIES = {
  '24k_mieng_nhan': {
    id: '24k_mieng_nhan',
    name: 'Vàng miếng & Nhẫn 24K (999.9)',
    shortName: 'Vàng miếng & Nhẫn 24K',
    icon: '🏆',
    order: 1,
  },
  '24k_nu_trang': {
    id: '24k_nu_trang',
    name: 'Nữ trang 24K & Vàng 980 - 99%',
    shortName: 'Nữ trang 24K & 980-99%',
    icon: '💍',
    order: 2,
  },
  '18k_22k': {
    id: '18k_22k',
    name: 'Vàng Tây 18K (750) & 22K (916)',
    shortName: 'Vàng 18K & 22K',
    icon: '✨',
    order: 3,
  },
  '14k_610': {
    id: '14k_610',
    name: 'Vàng Tây 14K (585) & Vàng 610',
    shortName: 'Vàng 14K & 610',
    icon: '🔸',
    order: 4,
  },
  '10k_khac': {
    id: '10k_khac',
    name: 'Vàng Tây 10K (416) & Vàng Trắng',
    shortName: 'Vàng 10K & Khác',
    icon: '⚪',
    order: 5,
  },
};

/** Phân loại mặt hàng vàng dựa vào tên gọi */
function assignCategory(name) {
  const n = (name || '').toLowerCase();

  // Nhóm 3: 18K / 22K
  if (
    n.includes('750') || n.includes('18k') || n.includes('75%') ||
    n.includes('916') || n.includes('22k') || n.includes('680') || n.includes('68%')
  ) {
    return CATEGORIES['18k_22k'];
  }

  // Nhóm 4: 14K / 610 / 585
  if (
    n.includes('610') || n.includes('14k') || n.includes('585') ||
    n.includes('58,3%') || n.includes('58.3%') || n.includes('61%') ||
    n.includes('650') || n.includes('580')
  ) {
    return CATEGORIES['14k_610'];
  }

  // Nhóm 5: 10K / 416 / 375 / 333 / Vàng Trắng
  if (
    n.includes('10k') || n.includes('416') || n.includes('410') ||
    n.includes('41.7%') || n.includes('41,7%') || n.includes('375') ||
    n.includes('9k') || n.includes('333') || n.includes('8k') ||
    n.includes('trắng')
  ) {
    return CATEGORIES['10k_khac'];
  }

  // Nữ trang 24K hoặc vàng 99/98/95%
  if (
    n.includes('nữ trang') || n.includes('99%') || n.includes('9920') ||
    n.includes('985') || n.includes('980') || n.includes('950')
  ) {
    return CATEGORIES['24k_nu_trang'];
  }

  // Nhóm 1: Vàng miếng, vàng nhẫn trơn 9999 / 99.99% / 24K
  if (
    n.includes('1l') || n.includes('10l') || n.includes('1kg') || n.includes('miếng') ||
    n.includes('nhẫn') || n.includes('kim bảo') || n.includes('phúc lộc tài') ||
    n.includes('sjc') || n.includes('pnj') || n.includes('999') || n.includes('99,99')
  ) {
    return CATEGORIES['24k_mieng_nhan'];
  }

  return CATEGORIES['24k_mieng_nhan'];
}

/** Tìm bảng giá vàng trong HTML */
function findPriceTable($) {
  const tables = $('table').toArray();
  for (const t of tables) {
    const text = $(t).text().replace(/\s+/g, ' ').trim();
    if (text.includes('Loại vàng') || text.toLowerCase().includes('loại')) {
      return $(t);
    }
  }
  return tables.length ? $(tables[0]) : null;
}

function toNumber(priceStr) {
  if (typeof priceStr === 'number') return priceStr;
  return parseInt(String(priceStr).replace(/[.,]/g, ''), 10) || 0;
}

/**
 * Trích xuất tất cả các dòng dữ liệu hợp lệ trong bảng HTML.
 */
function parseAllRows(html, brandLabel) {
  const $ = cheerio.load(html);
  const table = findPriceTable($);
  if (!table) {
    console.warn(`[${brandLabel}] Không tìm thấy thẻ <table> trong HTML`);
    return [];
  }

  const rowsOut = [];
  table.find('tr').each((_, tr) => {
    const cells = $(tr).find('td').toArray();
    if (!cells.length) return;
    let texts = cells.map((c) => $(c).text().replace(/\s+/g, ' ').trim());

    while (texts.length && texts[0] === '') texts.shift();
    if (!texts.length) return;

    const loaiVang = texts[0];
    if (!loaiVang || loaiVang.toLowerCase().includes('loại') || loaiVang.toLowerCase().includes('ngày')) {
      return; // Dòng tiêu đề
    }

    const prices = [];
    for (const t of texts.slice(1)) {
      const m = t.match(PRICE_RE);
      if (m) prices.push(m[0]);
      if (prices.length === 2) break;
    }
    if (prices.length < 2) return;

    const buy = toNumber(prices[0]);
    const sell = toNumber(prices[1]);
    const cat = assignCategory(loaiVang);

    rowsOut.push({
      name: loaiVang,
      buy,
      sell,
      category: cat.id,
      categoryName: cat.name,
      categoryShortName: cat.shortName,
      categoryIcon: cat.icon,
      order: cat.order,
    });
  });

  return rowsOut;
}

const isValidNum = (n) => Number.isFinite(n) && n > 0;

module.exports = {
  PRICE_RE,
  PRICE_RE_G,
  CATEGORIES,
  assignCategory,
  findPriceTable,
  toNumber,
  parseAllRows,
  isValidNum,
};
