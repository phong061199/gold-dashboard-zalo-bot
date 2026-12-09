// Nguồn: vang.today — API theo dõi giá vàng thế giới (XAUUSD) & các hãng vàng trong nước
const { CATEGORIES } = require('./common/parseGoldTable');

const BASE_URL = 'https://www.vang.today/api/prices';

async function fetchWorldGold() {
  const res = await fetch(`${BASE_URL}?type=XAUUSD`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) throw new Error(`vang.today: HTTP ${res.status}`);
  const json = await res.json();

  let price = 0;
  let updatedAt = Date.now();

  if (json) {
    if (json.timestamp) {
      updatedAt = json.timestamp * 1000;
    }

    if (json.buy != null || json.sell != null || json.price != null) {
      price = (json.sell > 0 ? json.sell : json.buy) || json.price || 0;
    } else if (Array.isArray(json.data) && json.data.length > 0) {
      const item = json.data[0];
      price = (item.sell > 0 ? item.sell : item.buy) || item.price || 0;
      if (item.update_time) updatedAt = item.update_time * 1000;
    }
  }

  if (!price) {
    throw new Error('vang.today: không đọc được giá XAUUSD');
  }

  return {
    price,
    updatedAt,
  };
}

/**
 * Lấy giá vàng DOJI từ vang.today
 */
async function fetchDoji() {
  const res = await fetch(`${BASE_URL}?action=current`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`DOJI (vang.today): HTTP ${res.status}`);
  const json = await res.json();
  const list = json.data || [];

  const cat = CATEGORIES['24k_mieng_nhan'];
  const items = [];

  const dojiItems = list.filter((x) => x.type_code && x.type_code.startsWith('DO'));
  if (!dojiItems.length) throw new Error('DOJI (vang.today): không có dữ liệu');

  const NAMES = {
    DOHCML: 'Vàng miếng DOJI TP.HCM',
    DOHNL: 'Vàng miếng DOJI Hà Nội',
    DOJINHTV: 'Nhẫn tròn ép vỉ Hưng Thịnh Vượng 999.9',
  };

  for (const it of dojiItems) {
    items.push({
      name: NAMES[it.type_code] || `Vàng DOJI (${it.type_code})`,
      buy: it.buy,
      sell: it.sell,
      spread: it.sell > 0 && it.buy > 0 ? it.sell - it.buy : 0,
      category: cat.id,
      categoryName: cat.name,
      categoryShortName: cat.shortName,
      categoryIcon: cat.icon,
      order: it.type_code === 'DOJINHTV' ? 2 : 1,
    });
  }

  const flagship = items.find((i) => i.name.includes('TP.HCM')) || items[0];

  return {
    brand: 'DOJI',
    buy: flagship.buy,
    sell: flagship.sell,
    updatedAt: (json.current_time || Math.floor(Date.now() / 1000)) * 1000,
    typeLabel: flagship.name,
    items,
  };
}

/**
 * Lấy giá vàng Bảo Tín Minh Châu từ vang.today
 */
async function fetchBtmc() {
  const res = await fetch(`${BASE_URL}?action=current`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Bảo Tín Minh Châu (vang.today): HTTP ${res.status}`);
  const json = await res.json();
  const list = json.data || [];

  const cat = CATEGORIES['24k_mieng_nhan'];
  const items = [];

  const btmcItems = list.filter((x) => x.type_code && x.type_code.startsWith('BT'));
  if (!btmcItems.length) throw new Error('Bảo Tín Minh Châu (vang.today): không có dữ liệu');

  const NAMES = {
    BTSJC: 'Vàng miếng SJC Bảo Tín Minh Châu',
    BT9999NTT: 'Nhẫn tròn trơn Vàng Rồng Thăng Long 999.9',
  };

  for (const it of btmcItems) {
    items.push({
      name: NAMES[it.type_code] || `Vàng Bảo Tín (${it.type_code})`,
      buy: it.buy,
      sell: it.sell,
      spread: it.sell > 0 && it.buy > 0 ? it.sell - it.buy : 0,
      category: cat.id,
      categoryName: cat.name,
      categoryShortName: cat.shortName,
      categoryIcon: cat.icon,
      order: it.type_code === 'BT9999NTT' ? 2 : 1,
    });
  }

  const flagship = items.find((i) => i.name.includes('Rồng Thăng Long')) || items[0];

  return {
    brand: 'Bảo Tín Minh Châu',
    buy: flagship.buy,
    sell: flagship.sell,
    updatedAt: (json.current_time || Math.floor(Date.now() / 1000)) * 1000,
    typeLabel: flagship.name,
    items,
  };
}

module.exports = { fetchWorldGold, fetchDoji, fetchBtmc };
