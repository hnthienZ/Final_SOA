FROM node:20-alpine
WORKDIR /app/services/payment-service
COPY services/payment-service/package*.json ./
RUN npm install --omit=dev
COPY shared /app/shared
COPY services/payment-service ./
EXPOSE 8006
CMD ["npm", "start"]
