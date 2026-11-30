FROM node:20-alpine
WORKDIR /app/services/order-service
COPY services/order-service/package*.json ./
RUN npm install --omit=dev
COPY shared /app/shared
COPY services/order-service ./
EXPOSE 8004
CMD ["npm", "start"]
