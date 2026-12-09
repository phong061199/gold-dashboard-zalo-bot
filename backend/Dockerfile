# Image Node.js Alpine siêu nhẹ (~120MB thay vì >2GB của Playwright cũ),
# chạy êm ái trên VPS, PC và cả TV Box / Armbian (giống bot Zalo của bạn).
FROM node:20-alpine

WORKDIR /app

# Cài đặt timezone và curl nếu cần
RUN apk add --no-cache tzdata
ENV TZ=Asia/Ho_Chi_Minh

COPY package*.json ./
RUN npm ci --omit=dev || npm install --omit=dev

COPY . .

ENV NODE_ENV=development
ENV PORT=1284
# Mặc định cào giá mỗi 15 phút (tùy biến qua biến môi trường SCRAPE_CRON trong docker-compose.yml)
ENV SCRAPE_CRON="*/15 * * * *"

EXPOSE 1284

# Chạy với --watch để tự động cập nhật khi sửa file
CMD ["node", "--watch", "server.js"]
