FROM node:20-alpine
WORKDIR /app/services/auth-service
COPY services/auth-service/package*.json ./
RUN npm install --omit=dev
COPY shared /app/shared
COPY services/auth-service ./
EXPOSE 8001
CMD ["npm", "start"]
