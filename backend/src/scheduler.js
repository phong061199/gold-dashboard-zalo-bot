const cron = require('node-cron');
const { updateAll } = require('./aggregator');
const { crawlAndSyncHistory } = require('./scrapers/historyCrawler');

const INTERVAL_CRON = process.env.SCRAPE_CRON || '*/15 * * * *'; // mặc định mỗi 15 phút

function startScheduler() {
  // Cào ngay 1 lần lúc khởi động để có dữ liệu hiển thị liền, không phải đợi 15 phút.
  updateAll().then(() => console.log('[scheduler] Đã lấy giá lần đầu.'));

  // Đồng bộ lịch sử 3 tháng (90 ngày) chạy ngầm
  crawlAndSyncHistory(90)
    .then((res) =>
      console.log(
        `[scheduler] Đồng bộ lịch sử 3 tháng thành công (${res.uniqueDays} ngày, ${res.totalPoints} điểm).`
      )
    )
    .catch((err) => console.error('[scheduler] Lỗi đồng bộ lịch sử 3 tháng:', err.message));

  cron.schedule(INTERVAL_CRON, async () => {
    console.log('[scheduler] Đang cập nhật giá...');
    await updateAll();
    console.log('[scheduler] Cập nhật xong.');
  });

  // Tự động đồng bộ lại lịch sử 3 tháng mỗi ngày lúc 00:05 đêm
  cron.schedule('5 0 * * *', async () => {
    console.log('[scheduler] Bắt đầu đồng bộ định kỳ lịch sử 3 tháng hàng ngày...');
    try {
      await crawlAndSyncHistory(90);
    } catch (err) {
      console.error('[scheduler] Lỗi đồng bộ định kỳ lịch sử:', err.message);
    }
  });

  console.log(`[scheduler] Lịch cào giá: "${INTERVAL_CRON}"`);
}

module.exports = { startScheduler };
