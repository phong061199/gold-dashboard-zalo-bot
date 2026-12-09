const { getCurrent, getHistory } = require('../store');
const { analyzeGoldNews } = require('./newsAnalyzer');

const SUBJECT_META = {
  sjc: { name: 'Vàng miếng SJC (1L, 10L)', isWorld: false },
  pnj: { name: 'Vàng Nhẫn Trơn PNJ 999.9', isWorld: false },
  mihong: { name: 'Vàng Mi Hồng 999', isWorld: false },
  ngocdu: { name: 'Vàng Nhẫn Ngọc Của 9999', isWorld: false },
  doji: { name: 'Vàng DOJI TP.HCM', isWorld: false },
  btmc: { name: 'Vàng Bảo Tín Minh Châu', isWorld: false },
  sj9999: { name: 'Nhẫn Trơn SJC 99.99%', isWorld: false },
  gold610: { name: 'Vàng Tây 610 (14K)', isWorld: false },
  world: { name: 'Vàng Thế Giới (XAU/USD)', isWorld: true },
};

// Nhóm lịch sử thành nến ngày (Daily OHLC) theo giờ VN (UTC+7)
function buildDailyCandles(history, currentSnapshot, extractor) {
  const byDay = new Map();

  for (const pt of history) {
    const val = extractor(pt);
    if (!val || val <= 0) continue;
    const dStr = new Date(pt.timestamp + 7 * 3600 * 1000).toISOString().split('T')[0];
    if (!byDay.has(dStr)) {
      byDay.set(dStr, { date: dStr, open: val, high: val, low: val, close: val, count: 1 });
    } else {
      const c = byDay.get(dStr);
      if (val > c.high) c.high = val;
      if (val < c.low) c.low = val;
      c.close = val;
      c.count++;
    }
  }

  // Cập nhật thêm điểm snapshot mới nhất nếu có
  if (currentSnapshot) {
    const curVal = extractor(currentSnapshot);
    if (curVal && curVal > 0) {
      const ts = currentSnapshot.timestamp || Date.now();
      const dStr = new Date(ts + 7 * 3600 * 1000).toISOString().split('T')[0];
      if (!byDay.has(dStr)) {
        byDay.set(dStr, { date: dStr, open: curVal, high: curVal, low: curVal, close: curVal, count: 1 });
      } else {
        const c = byDay.get(dStr);
        if (curVal > c.high) c.high = curVal;
        if (curVal < c.low) c.low = curVal;
        c.close = curVal;
      }
    }
  }

  return Array.from(byDay.values()).sort((a, b) => a.date.localeCompare(b.date));
}

function sma(values, period) {
  if (values.length < period) return null;
  let sum = 0;
  for (let i = values.length - period; i < values.length; i++) sum += values[i];
  return sum / period;
}

function emaSeries(values, period) {
  if (!values.length) return [];
  const k = 2 / (period + 1);
  const out = [values[0]];
  for (let i = 1; i < values.length; i++) {
    out.push(values[i] * k + out[i - 1] * (1 - k));
  }
  return out;
}

function calcRSI(values, period = 14) {
  if (values.length <= period) return 50;
  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i++) {
    const diff = values[i] - values[i - 1];
    if (diff >= 0) gains += diff;
    else losses -= diff;
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;
  for (let i = period + 1; i < values.length; i++) {
    const diff = values[i] - values[i - 1];
    avgGain = (avgGain * (period - 1) + (diff > 0 ? diff : 0)) / period;
    avgLoss = (avgLoss * (period - 1) + (diff < 0 ? -diff : 0)) / period;
  }
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

function calcMACD(values) {
  if (values.length < 28) {
    return { macd: 0, signal: 0, histogram: 0, prevHistogram: 0, trend: 'Trung tính' };
  }
  const e12 = emaSeries(values, 12);
  const e26 = emaSeries(values, 26);
  const macdLine = e12.map((v, i) => v - e26[i]);
  const sigLine = emaSeries(macdLine, 9);
  const last = macdLine.length - 1;
  const macd = macdLine[last];
  const signal = sigLine[last];
  const histogram = macd - signal;
  const prevHistogram = macdLine[last - 1] - sigLine[last - 1];

  let trend = 'Trung tính';
  if (macd > signal && histogram > prevHistogram) trend = 'Tăng mạnh (Bullish Cross)';
  else if (macd > signal) trend = 'Tích cực (Trên đường Signal)';
  else if (macd < signal && histogram < prevHistogram) trend = 'Suy yếu (Bearish)';
  else if (macd < signal && histogram > prevHistogram) trend = 'Đang tạo đáy hồi phục';

  return { macd, signal, histogram, prevHistogram, trend };
}

function calcBollinger(values, period = 20, mult = 2) {
  if (values.length < period) {
    const last = values[values.length - 1] || 0;
    return { upper: last, middle: last, lower: last, percentB: 0.5, bandwidthPct: 0 };
  }
  const slice = values.slice(-period);
  const mean = slice.reduce((a, b) => a + b, 0) / period;
  const variance = slice.reduce((a, b) => a + (b - mean) ** 2, 0) / period;
  const std = Math.sqrt(variance);
  const upper = mean + mult * std;
  const lower = mean - mult * std;
  const current = values[values.length - 1];
  const percentB = upper !== lower ? (current - lower) / (upper - lower) : 0.5;
  const bandwidthPct = mean > 0 ? ((upper - lower) / mean) * 100 : 0;
  return { upper, middle: mean, lower, percentB, bandwidthPct };
}

function calcATR(candles, period = 14) {
  if (candles.length < 2) return 0;
  const trs = [];
  for (let i = 1; i < candles.length; i++) {
    const cur = candles[i];
    const prevClose = candles[i - 1].close;
    const tr = Math.max(
      cur.high - cur.low,
      Math.abs(cur.high - prevClose),
      Math.abs(cur.low - prevClose)
    );
    trs.push(tr);
  }
  const recent = trs.slice(-period);
  return recent.reduce((a, b) => a + b, 0) / recent.length;
}

// Hồi quy tuyến tính đơn giản (độ dốc % mỗi ngày)
function calcRegressionSlopePct(values, window = 14) {
  const slice = values.slice(-window);
  const n = slice.length;
  if (n < 3) return 0;
  let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0;
  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += slice[i];
    sumXY += i * slice[i];
    sumX2 += i * i;
  }
  const denom = n * sumX2 - sumX * sumX;
  if (denom === 0) return 0;
  const slope = (n * sumXY - sumX * sumY) / denom;
  const meanY = sumY / n;
  return meanY > 0 ? (slope / meanY) * 100 : 0;
}

function pearsonCorrelation(xs, ys) {
  const n = Math.min(xs.length, ys.length);
  if (n < 5) return 0;
  let sx = 0, sy = 0, sxy = 0, sx2 = 0, sy2 = 0;
  for (let i = 0; i < n; i++) {
    sx += xs[i]; sy += ys[i];
    sxy += xs[i] * ys[i];
    sx2 += xs[i] * xs[i]; sy2 += ys[i] * ys[i];
  }
  const num = n * sxy - sx * sy;
  const den = Math.sqrt((n * sx2 - sx * sx) * (n * sy2 - sy * sy));
  return den === 0 ? 0 : num / den;
}

function analyzeTechnicals(candles) {
  const closes = candles.map((c) => c.close);
  const n = closes.length;
  const current = closes[n - 1];
  const prev1 = n >= 2 ? closes[n - 2] : current;
  const prev3 = n >= 4 ? closes[n - 4] : closes[0];
  const prev7 = n >= 8 ? closes[n - 8] : closes[0];

  const sma5 = sma(closes, 5) || current;
  const sma10 = sma(closes, 10) || current;
  const sma20 = sma(closes, 20) || current;
  const sma50 = sma(closes, 50) || sma20;

  const rsi14 = calcRSI(closes, 14);
  const macd = calcMACD(closes);
  const bb = calcBollinger(closes, 20, 2);
  const atr14 = calcATR(candles, 14);
  const atrPct = current > 0 ? (atr14 / current) * 100 : 0.6;

  const slope7d = calcRegressionSlopePct(closes, 7);
  const slope14d = calcRegressionSlopePct(closes, 14);

  const roc1d = prev1 > 0 ? ((current - prev1) / prev1) * 100 : 0;
  const roc3d = prev3 > 0 ? ((current - prev3) / prev3) * 100 : 0;
  const roc7d = prev7 > 0 ? ((current - prev7) / prev7) * 100 : 0;

  // Hỗ trợ & kháng cự gần (7 ngày) và biên 14/30 ngày
  const slice7 = candles.slice(-7);
  const slice14 = candles.slice(-14);
  const slice30 = candles.slice(-30);
  const high7 = Math.max(...slice7.map((c) => c.high));
  const low7 = Math.min(...slice7.map((c) => c.low));
  const high14 = Math.max(...slice14.map((c) => c.high));
  const low14 = Math.min(...slice14.map((c) => c.low));
  const high30 = Math.max(...slice30.map((c) => c.high));
  const low30 = Math.min(...slice30.map((c) => c.low));

  // Điểm Pivot kinh điển + ngưỡng kỹ thuật gần cho phiên ngày mai
  const lastCandle = candles[n - 1];
  const pivot = (lastCandle.high + lastCandle.low + lastCandle.close) / 3;
  const r1 = 2 * pivot - lastCandle.low;
  const s1 = 2 * pivot - lastCandle.high;
  const nearSupport = Math.min(current * 0.994, Math.max(low14, Math.min(sma5, s1, low7)));
  const nearResistance = Math.max(current * 1.006, Math.min(high14, Math.max(high7, r1)));

  // Chấm điểm kỹ thuật tổng hợp (-100 .. +100)
  let score = 0;
  const signals = [];

  // 1. Cấu trúc đường MA (tối đa ±28 điểm)
  if (current > sma5 && sma5 > sma10) {
    score += 18;
    signals.push('Giá nằm trên SMA5 & SMA10 (xu hướng ngắn hạn tăng)');
  } else if (current < sma5 && sma5 < sma10) {
    score -= 18;
    signals.push('Giá dưới SMA5 & SMA10 (xu hướng ngắn hạn giảm)');
  } else if (current >= sma5) {
    score += 8;
    signals.push('Giá đang giữ trên đường trung bình 5 ngày');
  } else {
    score -= 8;
    signals.push('Giá tạm thời dưới đường trung bình 5 ngày');
  }

  if (current > sma20) {
    score += 10;
  } else {
    score -= 10;
  }

  // 2. Động lượng MACD (tối đa ±22 điểm)
  if (macd.macd > macd.signal && macd.histogram > macd.prevHistogram) {
    score += 22;
    signals.push('MACD cắt lên Signal & Histogram mở rộng dương');
  } else if (macd.macd > macd.signal) {
    score += 10;
    signals.push('MACD duy trì trên đường tín hiệu');
  } else if (macd.macd < macd.signal && macd.histogram > macd.prevHistogram) {
    score += 8;
    signals.push('MACD Histogram thu hẹp âm — dấu hiệu chững đà giảm & hồi phục');
  } else {
    score -= 16;
    signals.push('MACD dưới Signal — áp lực giảm ngắn hạn');
  }

  // 3. Chỉ báo RSI(14) (tối đa ±18 điểm)
  let rsiStatus = 'Trung tính';
  if (rsi14 >= 72) {
    rsiStatus = 'Quá mua (Overbought)';
    score -= 12; // Cảnh báo điều chỉnh kỹ thuật
    signals.push(`RSI(14) đạt ${rsi14.toFixed(1)} (vùng quá mua, dễ có nhịp rung lắc chốt lời)`);
  } else if (rsi14 >= 55) {
    rsiStatus = 'Động lượng tăng';
    score += 14;
    signals.push(`RSI(14) = ${rsi14.toFixed(1)} nằm trong vùng tăng khỏe`);
  } else if (rsi14 <= 30) {
    rsiStatus = 'Quá bán (Oversold)';
    score += 16; // Cơ hội bật hồi kỹ thuật
    signals.push(`RSI(14) = ${rsi14.toFixed(1)} (vùng quá bán, lực hồi phục cao)`);
  } else if (rsi14 < 45) {
    rsiStatus = 'Hồi phục từ vùng thấp';
    score -= 4;
    signals.push(`RSI(14) = ${rsi14.toFixed(1)} còn dư địa tăng lớn trước khi quá mua`);
  } else {
    signals.push(`RSI(14) = ${rsi14.toFixed(1)} ở vùng cân bằng`);
  }

  // 4. Độ dốc xu hướng 7 ngày & ROC 3 ngày (tối đa ±20 điểm)
  const momentumPts = Math.max(-20, Math.min(20, slope7d * 18 + roc3d * 2.5));
  score += momentumPts;

  // 5. Bollinger Bands vị trí giá (tối đa ±12 điểm)
  if (bb.percentB > 0.95) {
    score -= 6;
    signals.push('Giá chạm dải trên Bollinger Band (có thể gặp cản ngắn hạn)');
  } else if (bb.percentB < 0.1) {
    score += 10;
    signals.push('Giá chạm dải dưới Bollinger Band (vùng hỗ trợ bật lại)');
  } else if (bb.percentB >= 0.5) {
    score += 6;
  } else {
    score -= 4;
  }

  const techScore = Math.max(-100, Math.min(100, Math.round(score)));

  return {
    candleCount: n,
    current,
    prev1,
    roc1d: +roc1d.toFixed(2),
    roc3d: +roc3d.toFixed(2),
    roc7d: +roc7d.toFixed(2),
    sma5,
    sma10,
    sma20,
    sma50,
    rsi14: +rsi14.toFixed(2),
    rsiStatus,
    macd: {
      macd: +macd.macd.toFixed(2),
      signal: +macd.signal.toFixed(2),
      histogram: +macd.histogram.toFixed(2),
      trend: macd.trend,
    },
    bollinger: {
      upper: bb.upper,
      middle: bb.middle,
      lower: bb.lower,
      percentB: +bb.percentB.toFixed(2),
      bandwidthPct: +bb.bandwidthPct.toFixed(2),
    },
    atr14,
    atrPct: +atrPct.toFixed(2),
    slope7d: +slope7d.toFixed(3),
    slope14d: +slope14d.toFixed(3),
    support: nearSupport,
    resistance: nearResistance,
    high14,
    low14,
    high30,
    low30,
    techScore,
    signals,
  };
}

// Phân tích độ trễ & chênh lệch giữa Vàng Thế Giới và Vàng Trong Nước
function analyzeWorldDomesticLink(history, currentSnapshot, subjectKey) {
  const worldCandles = buildDailyCandles(history, currentSnapshot, (p) => p.world?.price);
  const worldTech = analyzeTechnicals(worldCandles);

  const domCandles = buildDailyCandles(history, currentSnapshot, (p) => p.sources?.[subjectKey]?.sell);
  const domMap = new Map(domCandles.map((c) => [c.date, c.close]));

  const spreads = [];
  const wChanges = [];
  const dChanges = [];

  let prevW = null;
  let prevD = null;

  for (const wc of worldCandles.slice(-45)) {
    const dc = domMap.get(wc.date);
    if (dc && wc.close > 0) {
      const convertedVnd = wc.close * 25400 * 1.20565;
      spreads.push(dc - convertedVnd);
      if (prevW && prevD) {
        wChanges.push((wc.close - prevW) / prevW);
        dChanges.push((dc - prevD) / prevD);
      }
      prevW = wc.close;
      prevD = dc;
    }
  }

  const currentWorld = worldTech.current;
  const currentWorldVnd = currentWorld * 25400 * 1.20565;
  const currentDom = domCandles.length ? domCandles[domCandles.length - 1].close : 0;
  const currentSpread = currentDom - currentWorldVnd;
  const avgSpread30d = spreads.length
    ? spreads.slice(-30).reduce((a, b) => a + b, 0) / Math.min(30, spreads.length)
    : currentSpread;

  const spreadDeviation = currentSpread - avgSpread30d; // Dương -> đắt hơn bình thường, Âm -> đang rẻ hơn bình thường (bị trễ nhịp tăng thế giới)
  const corr = pearsonCorrelation(wChanges, dChanges);

  // Khi vàng thế giới tăng 3 ngày gần đây nhưng trong nước chưa phản ánh hết -> lực kéo tăng cho ngày mai
  let worldLeadScore = worldTech.techScore * 0.55;
  if (worldTech.roc1d > 0.5) worldLeadScore += 18;
  else if (worldTech.roc1d < -0.5) worldLeadScore -= 18;

  if (worldTech.roc3d > 1.2) worldLeadScore += 15;
  else if (worldTech.roc3d < -1.2) worldLeadScore -= 15;

  // Nếu chênh lệch hiện tại đang thấp hơn trung bình 30 ngày > 1 triệu -> trong nước có dư địa bắt kịp đà tăng
  if (spreadDeviation < -800_000) worldLeadScore += 14;
  else if (spreadDeviation > 1_500_000) worldLeadScore -= 12;

  worldLeadScore = Math.max(-100, Math.min(100, Math.round(worldLeadScore)));

  return {
    worldTech,
    currentWorld,
    currentWorldVnd,
    currentSpread,
    avgSpread30d,
    spreadDeviation,
    correlation30d: +corr.toFixed(2),
    worldLeadScore,
  };
}

function roundPrice(val, isWorld) {
  if (isWorld) return Math.round(val * 2) / 2; // bước 0.5 USD
  return Math.round(val / 50_000) * 50_000; // bước 50k VND (0.05 tr/lượng)
}

function formatMoneyText(val, isWorld) {
  if (isWorld) return `$${val.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}/oz`;
  return `${(val / 1_000_000).toFixed(2)} tr/lượng`;
}

// Sinh nhận định phân tích tổng hợp (hoặc dùng Gemini nếu có GEMINI_API_KEY)
async function buildAnalystNarrative(payload, newsData) {
  const { subjectName, isWorld, tech, worldLink, forecast } = payload;

  // Thử gọi Gemini nếu người dùng cấu hình GEMINI_API_KEY trong .env
  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey && apiKey.trim().length > 10) {
    try {
      const prompt = `Bạn là chuyên gia phân tích thị trường vàng (Technical + Macro News). Hãy viết bản nhận định NGẮN GỌN (tối đa 4 câu tiếng Việt, súc tích, không lan man) dự báo giá ${subjectName} ngày mai (${forecast.targetDate}):
- Giá hiện tại: ${formatMoneyText(tech.current, isWorld)}
- Dự báo ngày mai: ${forecast.directionLabel} (${forecast.expectedChangePct >= 0 ? '+' : ''}${forecast.expectedChangePct}%), biên độ ${formatMoneyText(forecast.targetLow, isWorld)} - ${formatMoneyText(forecast.targetHigh, isWorld)}, độ tin cậy ${forecast.confidence}%
- Kỹ thuật biểu đồ: RSI(14)=${tech.rsi14}, MACD=${tech.macd.trend}, ROC 3 ngày=${tech.roc3d}%, SMA5=${formatMoneyText(tech.sma5, isWorld)}, SMA20=${formatMoneyText(tech.sma20, isWorld)}
- Vàng thế giới XAU/USD: $${worldLink.currentWorld}/oz (biến động 1 ngày ${worldLink.worldTech.roc1d}%, 3 ngày ${worldLink.worldTech.roc3d}%)
- Điểm tin báo chí (${newsData.sentimentLabel}, score ${newsData.newsScore}/100):
${newsData.articles.slice(0, 5).map((a) => `  * [${a.source}] ${a.title}`).join('\n')}
Hãy nêu rõ lý do từ biểu đồ + tin tức báo chí và 1 lưu ý rủi ro cho ngày mai.`;

      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey.trim()}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.3, maxOutputTokens: 350 },
          }),
          signal: AbortSignal.timeout(8000),
        }
      );
      if (resp.ok) {
        const json = await resp.json();
        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (text) return { text, engine: 'Gemini AI + Quantitative Engine' };
      }
    } catch (err) {
      console.warn('[goldPredictor] Gemini fallback sang Quant+NLP engine:', err.message);
    }
  }

  // Deterministic AI Synthesis Engine (dựa 100% trên dữ liệu thực tế vừa phân tích)
  const lines = [];
  const dir = forecast.direction;

  if (isWorld) {
    if (dir === 'up') {
      lines.push(
        `XAU/USD đang có nhịp hồi phục mạnh (${tech.roc3d >= 0 ? '+' : ''}${tech.roc3d}% trong 3 phiên) với RSI(14) ở mức ${tech.rsi14} — còn dư địa tăng trước khi chạm ngưỡng quá mua.`
      );
    } else if (dir === 'down') {
      lines.push(
        `Biểu đồ XAU/USD phát tín hiệu suy yếu ngắn hạn (RSI ${tech.rsi14}, độ dốc 7 ngày ${tech.slope7d}%/ngày), áp lực chốt lời có thể kéo giá kiểm định vùng hỗ trợ ${formatMoneyText(tech.support, true)}.`
      );
    } else {
      lines.push(
        `XAU/USD đang dao động tích lũy quanh đường trung bình SMA20 (${formatMoneyText(tech.sma20, true)}) với RSI(14) cân bằng ở ${tech.rsi14}.`
      );
    }
  } else {
    const spreadDiffM = Math.abs(worldLink.spreadDeviation / 1_000_000).toFixed(2);
    const spreadNote = worldLink.spreadDeviation < 0
      ? `chênh lệch thế giới thu hẹp -${spreadDiffM} tr/lượng so với TB 30 ngày`
      : `chênh lệch thế giới cao hơn +${spreadDiffM} tr/lượng so với TB 30 ngày`;

    if (worldLink.worldTech.roc3d > 0.8 && Math.abs(tech.roc1d) < 0.4) {
      lines.push(
        `Giá vàng thế giới bật tăng +${worldLink.worldTech.roc3d}% trong 3 phiên gần nhất (lên $${worldLink.currentWorld}/oz) trong khi ${subjectName} phản ứng chậm hơn (${spreadNote}), tạo lực kéo hướng lên cho phiên ngày mai.`
      );
    } else if (dir === 'up' && tech.techScore < 0) {
      lines.push(
        `Dù đồ thị ${subjectName} ngắn hạn có nhịp điều chỉnh (RSI=${tech.rsi14}, ${tech.macd.trend}), lực kéo từ đà tăng vàng thế giới (+${worldLink.worldTech.roc3d}% lên $${worldLink.currentWorld}/oz) giúp xác suất hồi phục nhẹ vào ngày mai cao hơn.`
      );
    } else if (dir === 'up') {
      lines.push(
        `Trên đồ thị ${subjectName}, động lượng ngắn hạn đang tích cực (${tech.macd.trend}, RSI=${tech.rsi14}), đồng pha với xu hướng vàng thế giới ($${worldLink.currentWorld}/oz).`
      );
    } else if (dir === 'down' && tech.techScore > 0) {
      lines.push(
        `Dù giá ${subjectName} vẫn giữ nhịp ổn định trên biểu đồ, áp lực suy yếu từ vàng thế giới ($${worldLink.currentWorld}/oz) và tâm lý thận trọng tạo rủi ro điều chỉnh nhẹ ngày mai.`
      );
    } else if (dir === 'down') {
      lines.push(
        `Đồ thị ${subjectName} ghi nhận tín hiệu điều chỉnh (${tech.macd.trend}, RSI=${tech.rsi14}), giá có xu hướng lùi về vùng hỗ trợ gần ${formatMoneyText(tech.support, false)}.`
      );
    } else {
      lines.push(
        `${subjectName} đang đi ngang tích lũy quanh ${formatMoneyText(tech.current, false)} (RSI=${tech.rsi14}), chờ tín hiệu bứt phá rõ ràng qua ngưỡng kháng cự ${formatMoneyText(tech.resistance, false)}.`
      );
    }
  }

  // Kết hợp tin tức báo chí
  if (newsData.newsScore >= 15) {
    lines.push(
      `Báo chí tài chính trong nước và quốc tế ghi nhận tâm lý ${newsData.sentimentLabel.toLowerCase()} (${newsData.bullishCount}/${newsData.uniqueCount} tin tích cực; tiêu điểm: ${newsData.keyCatalysts.join(', ') || 'đà tăng vàng thế giới'}).`
    );
  } else if (newsData.newsScore <= -15) {
    lines.push(
      `Tin tức báo chí đang thiên về thận trọng/tiêu cực (${newsData.bearishCount}/${newsData.uniqueCount} tin cảnh báo áp lực giảm; tâm điểm: ${newsData.keyCatalysts.join(', ') || 'áp lực USD & chốt lời'}).`
    );
  } else {
    lines.push(
      `Luồng tin báo chí hiện đang giằng co đa chiều (${newsData.bullishCount} tích cực / ${newsData.bearishCount} tiêu cực), thị trường chờ thêm chất xúc tác vĩ mô mới.`
    );
  }

  // Khuyến nghị / Ngưỡng cần theo dõi
  lines.push(
    `Mốc kỹ thuật quan trọng ngày mai: Hỗ trợ ${formatMoneyText(tech.support, isWorld)} · Kháng cự ${formatMoneyText(tech.resistance, isWorld)}.`
  );

  return {
    text: lines.join(' '),
    engine: 'AI Quant Chart + Live Press Fusion',
  };
}

/**
 * Dự đoán giá vàng ngày mai dựa trên:
 * 1) Phân tích biểu đồ kỹ thuật đa khung (SMA, RSI, MACD, Bollinger, ATR, Regression)
 * 2) Độ trễ Vàng Thế Giới <-> Vàng Trong Nước (Spread Parity & Beta)
 * 3) Phân tích tin tức báo chí trực tuyến mới nhất
 */
async function predictTomorrowGold(subject = 'sjc') {
  const subjectKey = SUBJECT_META[subject] ? subject : 'sjc';
  const meta = SUBJECT_META[subjectKey];

  const [history, currentSnapshot, newsData] = await Promise.all([
    Promise.resolve(getHistory()),
    Promise.resolve(getCurrent()),
    analyzeGoldNews(),
  ]);

  const extractor = meta.isWorld
    ? (p) => p.world?.price
    : (p) => p.sources?.[subjectKey]?.sell;

  const candles = buildDailyCandles(history, currentSnapshot, extractor);
  if (candles.length < 5) {
    throw new Error(`Chưa đủ dữ liệu lịch sử cho ${meta.name} để chạy AI dự báo.`);
  }

  const tech = analyzeTechnicals(candles);
  const worldLink = analyzeWorldDomesticLink(history, currentSnapshot, meta.isWorld ? 'sjc' : subjectKey);

  // Điểm tổng hợp đa nhân tố (-100 .. +100)
  let totalScore;
  if (meta.isWorld) {
    totalScore = 0.65 * tech.techScore + 0.35 * newsData.newsScore;
  } else {
    totalScore = 0.45 * tech.techScore + 0.30 * worldLink.worldLeadScore + 0.25 * newsData.newsScore;
  }
  totalScore = Math.max(-100, Math.min(100, Math.round(totalScore)));

  // Xác định xu hướng dự báo
  let direction = 'sideways';
  let directionLabel = 'ĐI NGANG (BIÊN ĐỘ HẸP)';
  if (totalScore >= 30) {
    direction = 'up';
    directionLabel = 'XU HƯỚNG TĂNG';
  } else if (totalScore >= 12) {
    direction = 'up';
    directionLabel = 'TĂNG NHẸ';
  } else if (totalScore <= -30) {
    direction = 'down';
    directionLabel = 'XU HƯỚNG GIẢM';
  } else if (totalScore <= -12) {
    direction = 'down';
    directionLabel = 'GIẢM NHẸ';
  }

  // Tính toán biên độ giá dự báo ngày mai theo ATR thực tế
  const effectiveAtrPct = Math.max(0.4, Math.min(2.0, tech.atrPct || 0.75));
  let expectedChangePct = (totalScore / 100) * (effectiveAtrPct * 1.15);

  // Hiệu chỉnh thêm nếu vàng thế giới vừa bứt phá mạnh mà vàng trong nước chưa điều chỉnh
  if (!meta.isWorld && worldLink.worldTech.roc1d > 0.6 && Math.abs(tech.roc1d) < 0.2) {
    expectedChangePct += Math.min(0.65, worldLink.worldTech.roc1d * 0.45);
  } else if (!meta.isWorld && worldLink.worldTech.roc1d < -0.6 && Math.abs(tech.roc1d) < 0.2) {
    expectedChangePct -= Math.min(0.65, Math.abs(worldLink.worldTech.roc1d) * 0.45);
  }

  expectedChangePct = +Math.max(-2.2, Math.min(2.2, expectedChangePct)).toFixed(2);

  const predictedCenter = roundPrice(tech.current * (1 + expectedChangePct / 100), meta.isWorld);
  const halfBand = Math.max(
    meta.isWorld ? 12 : 350_000,
    tech.current * ((effectiveAtrPct * 0.6) / 100)
  );
  const targetLow = roundPrice(predictedCenter - halfBand, meta.isWorld);
  const targetHigh = roundPrice(predictedCenter + halfBand, meta.isWorld);

  // Tính giá Mua vào dự kiến ngày mai (dựa trên chênh lệch Mua-Bán hiện tại)
  let currentBuy = null;
  let predictedBuyCenter = null;
  if (!meta.isWorld && currentSnapshot?.sources?.[subjectKey]) {
    currentBuy = currentSnapshot.sources[subjectKey].buy || null;
    if (currentBuy && tech.current > currentBuy) {
      const currentSpread = tech.current - currentBuy;
      predictedBuyCenter = roundPrice(predictedCenter - currentSpread, false);
    }
  }

  // Tính độ tin cậy (52% - 85%) dựa trên sự đồng thuận giữa Biểu đồ, Thế giới và Báo chí
  const signs = meta.isWorld
    ? [Math.sign(tech.techScore), Math.sign(newsData.newsScore)]
    : [Math.sign(tech.techScore), Math.sign(worldLink.worldLeadScore), Math.sign(newsData.newsScore)];
  const dominantSign = Math.sign(totalScore);
  const alignedCount = signs.filter((s) => s === dominantSign && s !== 0).length;
  const alignmentRatio = signs.length ? alignedCount / signs.length : 0.5;
  const strengthBonus = Math.min(18, Math.abs(totalScore) * 0.25);
  const confidence = Math.round(Math.max(52, Math.min(86, 52 + alignmentRatio * 18 + strengthBonus)));

  // Ngày mai theo giờ VN
  const tomorrowMs = Date.now() + 24 * 3600 * 1000 + 7 * 3600 * 1000;
  const tDate = new Date(tomorrowMs);
  const targetDate = `${String(tDate.getUTCDate()).padStart(2, '0')}/${String(tDate.getUTCMonth() + 1).padStart(2, '0')}/${tDate.getUTCFullYear()}`;

  const forecast = {
    targetDate,
    direction,
    directionLabel,
    totalScore,
    confidence,
    currentPrice: tech.current,
    currentBuy,
    predictedCenter,
    predictedBuyCenter,
    targetLow,
    targetHigh,
    expectedChangePct,
    expectedChangeVndOrUsd: predictedCenter - tech.current,
  };

  const narrative = await buildAnalystNarrative(
    { subjectName: meta.name, isWorld: meta.isWorld, tech, worldLink, forecast },
    newsData
  );

  return {
    generatedAt: new Date().toISOString(),
    subject: subjectKey,
    subjectName: meta.name,
    isWorld: meta.isWorld,
    forecast,
    chartAnalysis: {
      score: tech.techScore,
      candleCount: tech.candleCount,
      roc1d: tech.roc1d,
      roc3d: tech.roc3d,
      roc7d: tech.roc7d,
      rsi14: tech.rsi14,
      rsiStatus: tech.rsiStatus,
      macd: tech.macd,
      sma5: tech.sma5,
      sma10: tech.sma10,
      sma20: tech.sma20,
      bollinger: tech.bollinger,
      atr14: tech.atr14,
      atrPct: tech.atrPct,
      support: tech.support,
      resistance: tech.resistance,
      signals: tech.signals,
    },
    worldLead: {
      score: worldLink.worldLeadScore,
      currentWorld: worldLink.currentWorld,
      worldRoc1d: worldLink.worldTech.roc1d,
      worldRoc3d: worldLink.worldTech.roc3d,
      worldRsi14: worldLink.worldTech.rsi14,
      currentWorldVnd: Math.round(worldLink.currentWorldVnd),
      currentSpread: Math.round(worldLink.currentSpread),
      avgSpread30d: Math.round(worldLink.avgSpread30d),
      spreadDeviation: Math.round(worldLink.spreadDeviation),
      correlation30d: worldLink.correlation30d,
    },
    newsAnalysis: newsData,
    narrative: narrative.text,
    engine: narrative.engine,
  };
}

module.exports = { predictTomorrowGold, SUBJECT_META };
