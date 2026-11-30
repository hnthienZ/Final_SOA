FROM node:20-alpine
WORKDIR /app/services/product-service
COPY services/product-service/package*.json ./
RUN npm install --omit=dev
COPY shared /app/shared
COPY services/product-service ./
RUN mkdir -p /data/uploads
EXPOSE 8002
CMD ["npm", "start"]
