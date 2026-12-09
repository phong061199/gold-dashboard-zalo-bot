const cheerio = require('cheerio');

const NEWS_SOURCES = [
  {
    id: 'google_vn',
    name: 'Google News VN',
    type: 'rss',
    lang: 'vi',
    url: 'https://news.google.com/rss/search?q=gi%C3%A1+v%C3%A0ng+SJC+th%E1%BA%BF+gi%E1%BB%9Bi+when:4d&hl=vi&gl=VN&ceid=VN:vi',
  },
  {
    id: 'google_vn_forecast',
    name: 'Google News Dự báo',
    type: 'rss',
    lang: 'vi',
    url: 'https://news.google.com/rss/search?q=d%E1%BB%B1+b%C3%A1o+gi%C3%A1+v%C3%A0ng+ng%C3%A0y+mai+tu%E1%BA%A7n+t%E1%BB%9Bi+when:5d&hl=vi&gl=VN&ceid=VN:vi',
  },
  {
    id: 'google_en',
    name: 'Global Financial Press',
    type: 'rss',
    lang: 'en',
    url: 'https://news.google.com/rss/search?q=gold+price+XAUUSD+forecast+when:3d&hl=en-US&gl=US&ceid=US:en',
  },
  {
    id: 'vnexpress',
    name: 'VnExpress',
    type: 'rss',
    lang: 'vi',
    filterGold: true,
    url: 'https://vnexpress.net/rss/kinh-doanh.rss',
  },
  {
    id: 'tuoitre',
    name: 'Tuổi Trẻ',
    type: 'rss',
    lang: 'vi',
    filterGold: true,
    url: 'https://tuoitre.vn/rss/kinh-doanh.rss',
  },
  {
    id: 'thanhnien',
    name: 'Thanh Niên',
    type: 'rss',
    lang: 'vi',
    filterGold: true,
    url: 'https://thanhnien.vn/rss/kinh-te.rss',
  },
];

// Từ khóa lọc bài liên quan trực tiếp đến thị trường vàng
const GOLD_RELEVANCE_RE = /\b(vàng|sjc|pnj|doji|mi hồng|nhẫn trơn|vàng miếng|xau|gold|bullion|precious metal)\b/i;

// Bộ từ điển cảm xúc tài chính chuyên biệt cho GIÁ VÀNG (Bullish vs Bearish)
const VI_BULLISH_RULES = [
  { re: /(tăng vọt|tăng sốc|bùng nổ|lập đỉnh|phá đỉnh|cao kỷ lục|xô đổ kỷ lục|vọt lên|leo thang|bứt phá)/gi, weight: 28, tag: 'Bứt phá mạnh' },
  { re: /(tăng mạnh|bật tăng|tăng trở lại|hồi phục mạnh|vượt mốc|chinh phục mốc|áp sát đỉnh|nhích tăng|đi lên)/gi, weight: 20, tag: 'Đà tăng tích cực' },
  { re: /(dự báo.*tăng|kỳ vọng.*tăng|hướng tới|trợ lực|hỗ trợ giá vàng|trú ẩn an toàn|nhu cầu.*tăng|gom mua|mua ròng)/gi, weight: 18, tag: 'Kỳ vọng tăng / Trú ẩn' },
  { re: /(fed.*(cắt|giảm|hạ).*lãi suất|lãi suất.*giảm|usd.*(giảm|suy yếu|lao dốc|hạ nhiệt)|đồng bạc xanh.*giảm)/gi, weight: 20, tag: 'USD yếu / Fed nới lỏng' },
  { re: /(căng thẳng.*địa chính trị|xung đột|bất ổn|lạm phát.*tăng)/gi, weight: 14, tag: 'Rủi ro địa chính trị' },
  { re: /\btăng\b/gi, weight: 8, tag: null },
];

const VI_BEARISH_RULES = [
  { re: /(lao dốc|giảm sốc|rơi tự do|bốc hơi|thủng mốc|xuyên thủng|rớt giá mạnh|bán tháo|sập mạnh)/gi, weight: -28, tag: 'Áp lực bán tháo' },
  { re: /(giảm mạnh|quay đầu giảm|đảo chiều giảm|trượt dốc|mất mốc|tuột dốc|suy giảm|hạ nhiệt)/gi, weight: -20, tag: 'Đảo chiều giảm' },
  { re: /(chốt lời|áp lực.*giảm|dự báo.*giảm|khó tăng|gặp cản|kháng cự mạnh|cung tăng|đấu thầu.*vàng|bình ổn)/gi, weight: -16, tag: 'Áp lực chốt lời / Cản' },
  { re: /(mua.*lỗ|lỗ ngay|lỗ nặng|chênh lệch.*nới rộng|cảnh báo.*rủi ro)/gi, weight: -12, tag: 'Cảnh báo chênh lệch / Lỗ' },
  { re: /(usd.*(tăng|mạnh lên|vững|giữ đà)|đồng bạc xanh.*tăng|fed.*(giữ nguyên|tăng).*lãi suất|diều hâu)/gi, weight: -18, tag: 'USD mạnh / Fed thắt chặt' },
  { re: /\b(giảm|rớt|thấp hơn)\b/gi, weight: -8, tag: null },
];

const VI_NEUTRAL_RE = /(đi ngang|ổn định|giằng co|chờ đợi|lình xình|thận trọng|ít biến động|dừng chân)/gi;

const EN_BULLISH_RULES = [
  { re: /(surges?|soars?|skyrockets?|all-time high|record high|breaks? above|rallies|jumps?)/gi, weight: 24, tag: 'Strong breakout' },
  { re: /(rebounds?|recovers?|climbs?|gains?|edges? higher|bullish|upside|safe-haven|rate cut|dovish|weak(er)? dollar)/gi, weight: 16, tag: 'Bullish momentum' },
  { re: /(rises?|higher|support holds)/gi, weight: 8, tag: null },
];

const EN_BEARISH_RULES = [
  { re: /(plunges?|crashes?|tumbles?|sinks?|breaks?.*uptrend|worst week|sell-?off|slumps?)/gi, weight: -24, tag: 'Breakdown / Sell-off' },
  { re: /(falls?|drops?|declines?|retreats?|bearish|pullback|profit-?taking|out of steam|faces.*test|resistance|dollar holds firm|strong(er)? dollar|hawkish)/gi, weight: -15, tag: 'Resistance / USD pressure' },
  { re: /(lower|downside|slips?|dips?)/gi, weight: -8, tag: null },
];

function stripHtml(html) {
  if (!html) return '';
  const withoutTags = html.replace(/<[^>]+>/g, ' ');
  return cheerio.load(`<div>${withoutTags}</div>`).text().replace(/\s+/g, ' ').trim();
}

function decodeTitle(rawTitle) {
  if (!rawTitle) return '';
  return cheerio.load(`<div>${rawTitle}</div>`).text().replace(/\s+/g, ' ').trim();
}

function cleanGoogleTitle(rawTitle, sourceName) {
  if (!rawTitle) return '';
  let t = rawTitle.trim();
  if (sourceName) {
    const suffix = ` - ${sourceName}`;
    if (t.endsWith(suffix)) t = t.slice(0, -suffix.length).trim();
  } else {
    t = t.replace(/\s+-\s+[^-]{2,40}$/, '').trim();
  }
  return t;
}

function tokenize(text) {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2)
  );
}

function jaccardSimilarity(setA, setB) {
  if (!setA.size || !setB.size) return 0;
  let intersect = 0;
  for (const w of setA) if (setB.has(w)) intersect++;
  return intersect / (setA.size + setB.size - intersect);
}

function scoreArticleSentiment(title, summary, lang, ageHours) {
  const fullText = `${title}. ${summary}`.toLowerCase();
  let score = 0;
  const tags = new Set();

  // Trọng số tiêu đề mạnh hơn phần tóm tắt (1.6x cho tiêu đề)
  const applyRules = (text, multiplier, rules) => {
    for (const rule of rules) {
      const matches = text.match(rule.re);
      if (matches && matches.length) {
        score += rule.weight * multiplier;
        if (rule.tag) tags.add(rule.tag);
      }
    }
  };

  if (lang === 'en') {
    applyRules(title.toLowerCase(), 1.5, EN_BULLISH_RULES);
    applyRules(title.toLowerCase(), 1.5, EN_BEARISH_RULES);
    if (summary) {
      applyRules(summary.toLowerCase(), 0.5, EN_BULLISH_RULES);
      applyRules(summary.toLowerCase(), 0.5, EN_BEARISH_RULES);
    }
  } else {
    applyRules(title.toLowerCase(), 1.5, VI_BULLISH_RULES);
    applyRules(title.toLowerCase(), 1.5, VI_BEARISH_RULES);
    if (summary) {
      applyRules(summary.toLowerCase(), 0.5, VI_BULLISH_RULES);
      applyRules(summary.toLowerCase(), 0.5, VI_BEARISH_RULES);
    }
    // Xử lý cụm phủ định phổ biến ("không giảm", "ngừng tăng", "chặn đà giảm")
    if (/(không giảm|chặn đà giảm|ngừng giảm)/.test(fullText)) score += 12;
    if (/(không tăng|ngừng tăng|hết đà tăng|khó vượt)/.test(fullText)) score -= 12;
    if (VI_NEUTRAL_RE.test(title.toLowerCase())) {
      score *= 0.5;
    }
  }

  // Giới hạn score từng bài trong [-45, +45]
  score = Math.max(-45, Math.min(45, score));

  // Trọng số độ mới (tin < 12h trọng số cao nhất, tin cũ hơn giảm dần)
  let recencyWeight = 1.0;
  if (ageHours <= 12) recencyWeight = 1.5;
  else if (ageHours <= 24) recencyWeight = 1.25;
  else if (ageHours <= 48) recencyWeight = 0.9;
  else recencyWeight = 0.55;

  let sentiment = 'neutral';
  if (score >= 8) sentiment = 'bullish';
  else if (score <= -8) sentiment = 'bearish';

  return {
    rawScore: Math.round(score),
    weightedScore: score * recencyWeight,
    recencyWeight,
    sentiment,
    tags: Array.from(tags).slice(0, 2),
  };
}

async function fetchSingleFeed(src) {
  const res = await fetch(src.url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      Accept: 'application/rss+xml, application/xml, text/xml, */*',
    },
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const xml = await res.text();
  const $ = cheerio.load(xml, { xmlMode: true });
  const now = Date.now();
  const articles = [];

  $('item').each((_, el) => {
    if (articles.length >= 12) return;
    const rawTitle = decodeTitle($(el).find('title').first().text().trim());
    const sourceNode = decodeTitle($(el).find('source').first().text().trim());
    const title = src.id.startsWith('google') ? cleanGoogleTitle(rawTitle, sourceNode) : rawTitle;
    const link = $(el).find('link').first().text().trim();
    const pubDateStr = $(el).find('pubDate').first().text().trim();
    const desc = stripHtml($(el).find('description').first().text().trim());

    if (!title) return;
    if (src.filterGold && !GOLD_RELEVANCE_RE.test(`${title} ${desc}`)) return;

    const pubMs = pubDateStr ? Date.parse(pubDateStr) : now;
    const timestamp = Number.isFinite(pubMs) ? pubMs : now;
    const ageHours = Math.max(0, (now - timestamp) / (1000 * 60 * 60));
    if (ageHours > 120) return; // Bỏ qua tin cũ quá 5 ngày

    const scored = scoreArticleSentiment(title, desc, src.lang, ageHours);
    articles.push({
      title,
      source: sourceNode || src.name,
      lang: src.lang,
      link,
      publishedAt: new Date(timestamp).toISOString(),
      ageHours: Math.round(ageHours * 10) / 10,
      summary: desc.slice(0, 180),
      ...scored,
    });
  });

  return articles;
}

/**
 * Quét & phân tích tin tức báo chí vàng trong nước + quốc tế theo thời gian thực
 */
async function analyzeGoldNews() {
  const results = await Promise.allSettled(NEWS_SOURCES.map((src) => fetchSingleFeed(src)));
  const rawArticles = [];
  const sourceStatus = [];

  results.forEach((r, idx) => {
    const src = NEWS_SOURCES[idx];
    if (r.status === 'fulfilled') {
      rawArticles.push(...r.value);
      sourceStatus.push({ name: src.name, ok: true, count: r.value.length });
    } else {
      sourceStatus.push({ name: src.name, ok: false, error: r.reason?.message || 'Error' });
    }
  });

  // Sắp xếp tin mới nhất trước, ưu tiên bài có tín hiệu rõ ràng
  rawArticles.sort((a, b) => a.ageHours - b.ageHours || Math.abs(b.rawScore) - Math.abs(a.rawScore));

  // Khử trùng lặp tiêu đề giống nhau giữa các báo
  const uniqueArticles = [];
  const tokenSets = [];
  for (const art of rawArticles) {
    const tSet = tokenize(art.title);
    const isDup = tokenSets.some((existing) => jaccardSimilarity(tSet, existing) >= 0.6);
    if (!isDup) {
      tokenSets.push(tSet);
      uniqueArticles.push(art);
    }
  }

  const topArticles = uniqueArticles.slice(0, 18);

  // Tổng hợp điểm cảm xúc báo chí (chuẩn hóa về thang -100 .. +100)
  let totalWeighted = 0;
  let totalWeights = 0;
  let bullishCount = 0;
  let bearishCount = 0;
  let neutralCount = 0;
  const tagFreq = new Map();

  for (const art of topArticles) {
    totalWeighted += art.weightedScore;
    totalWeights += art.recencyWeight;
    if (art.sentiment === 'bullish') bullishCount++;
    else if (art.sentiment === 'bearish') bearishCount++;
    else neutralCount++;

    for (const tag of art.tags) {
      tagFreq.set(tag, (tagFreq.get(tag) || 0) + 1);
    }
  }

  // Chuẩn hóa (-45..+45 average -> -100..+100)
  const avgScore = totalWeights > 0 ? totalWeighted / totalWeights : 0;
  const newsScore = Math.max(-100, Math.min(100, Math.round((avgScore / 26) * 100)));

  let sentimentLabel = 'Trung tính';
  if (newsScore >= 25) sentimentLabel = 'Tích cực (Hỗ trợ tăng)';
  else if (newsScore >= 10) sentimentLabel = 'Hơi tích cực';
  else if (newsScore <= -25) sentimentLabel = 'Tiêu cực (Áp lực giảm)';
  else if (newsScore <= -10) sentimentLabel = 'Hơi tiêu cực';

  const keyCatalysts = Array.from(tagFreq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([tag]) => tag);

  return {
    fetchedAt: new Date().toISOString(),
    totalScraped: rawArticles.length,
    uniqueCount: topArticles.length,
    newsScore,
    sentimentLabel,
    bullishCount,
    bearishCount,
    neutralCount,
    keyCatalysts,
    sources: sourceStatus,
    articles: topArticles.slice(0, 10),
  };
}

module.exports = { analyzeGoldNews };
