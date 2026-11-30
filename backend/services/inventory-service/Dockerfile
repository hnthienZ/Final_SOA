FROM node:20-alpine
WORKDIR /app/services/inventory-service
COPY services/inventory-service/package*.json ./
RUN npm install --omit=dev
COPY shared /app/shared
COPY services/inventory-service ./
EXPOSE 8003
CMD ["npm", "start"]
