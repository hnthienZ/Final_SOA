FROM node:20-alpine
WORKDIR /app/services/api-gateway
COPY services/api-gateway/package*.json ./
RUN npm install --omit=dev
COPY shared /app/shared
COPY services/api-gateway ./
EXPOSE 8000
CMD ["npm", "start"]
