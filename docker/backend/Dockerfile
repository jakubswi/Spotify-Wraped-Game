FROM alpine:latest

RUN apk update && apk upgrade --no-cache && \
    addgroup -S appgroup && adduser -S appuser -G appgroup

WORKDIR /app

COPY --from=builder /app/main .
RUN chmod +x main

USER appuser

EXPOSE 5000

CMD ["./main"]