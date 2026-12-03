# Đo năng suất phase Design

Plugin tự ghi số liệu khi designer làm việc với Claude Code trong repo đã chạy `/prism-design:init`.
Sau mỗi phiên, số liệu được đẩy lên dashboard trên Seshat:
https://ai-sdlc.onemount.dev/seshat/docs/nangnv2/prism-design-productivity/

Repo chưa init thì hook không làm gì.

## Hook ghi gì

| Hook | Ghi vào `docs/sdlc/.metrics/events.jsonl` |
|---|---|
| UserPromptSubmit | Tên lệnh slash và tham số đầu tiên, ví dụ `prism-design:gate lofi`. Prompt thường chỉ ghi mốc thời gian, không lưu nội dung |
| PostToolUse (Skill, Task, Agent) | Tên skill hoặc subagent Claude vừa gọi |
| Stop | Mốc Claude trả lời xong, dùng để tính giờ làm |
| Mọi hook ở trên | So `state.yml` với lần trước, ghi sự kiện đổi trạng thái bước kèm thời điểm |
| SessionEnd | Chạy `sync.mjs`, tính snapshot rồi đẩy lên Seshat ở tiến trình nền |

Mỗi sự kiện gắn với bước đang `in_progress` hoặc `needs_review` trong `state.yml`.

## Chỉ số được tính thế nào

| Chỉ số | Cách tính |
|---|---|
| Giờ làm của bước | Cộng khoảng cách giữa các sự kiện trong cùng phiên. Từ prompt tới lúc Claude xong tính tối đa 30 phút. Từ lúc Claude xong tới prompt kế tiếp tính tối đa 10 phút, phần dư coi là nghỉ |
| Giờ chờ duyệt | Tổng thời gian bước ở `needs_review`. Nếu không dùng `needs_review` thì lấy từ lần `/prism-design:gate` cuối tới lúc bước thành `approved` |
| Số lần trình gate | Số lần chạy `/prism-design:gate <bước>` |
| Bắt đầu, kết thúc | Lần đầu bước sang `in_progress` hoặc có sự kiện, và lúc bước thành `approved` |
| Số màn, số flow | Đếm file trong `03-lofi/screens` và `02-flow` |

Để giờ chờ đo chính xác, khi trình duyệt hãy đổi bước sang `needs_review`, duyệt xong thì đổi sang `approved`.

## Cài đặt cho mỗi designer

1. Có API key Seshat. Cách dễ nhất là đã thêm MCP `omSeshat` vào Claude Code, script tự đọc key ở `~/.claude.json`. Hoặc đặt biến môi trường `SESHAT_API_KEY`.
2. Được chủ project thêm vào team của project `prism-design-productivity` trên Seshat, để có quyền ghi.
3. Điền `owner.product_designer` trong `state.yml`. Nếu để trống, tên lấy từ `git config user.name`.

## Biến môi trường

| Biến | Tác dụng |
|---|---|
| `PRISM_METRICS=0` | Tắt hẳn việc ghi và đẩy số liệu |
| `PRISM_METRICS_UPLOAD=0` | Chỉ ghi local, không đẩy lên Seshat |
| `PRISM_METRICS_PROJECT` | Project Seshat đích, mặc định `nangnv2/prism-design-productivity` |
| `PRISM_DESIGNER` | Ghi đè tên designer |

## Chạy tay

```bash
node <plugin>/scripts/metrics/sync.mjs --dry      # xem snapshot, không đẩy
node <plugin>/scripts/metrics/sync.mjs --upload   # đẩy ngay, thêm --force để đẩy kể cả khi không đổi
```

Kết quả lần đẩy nền gần nhất nằm ở `docs/sdlc/.metrics/last-sync.log`.

## Trên Seshat

Mỗi dự án là một file `projects/<slug>.json`. `registry.json` được dựng lại từ danh sách file thật mỗi lần đẩy, nên nhiều designer đẩy cùng lúc cũng không mất dự án nào.
Dashboard đọc `registry.json`. Khi chưa có dự án thật, dashboard hiện số liệu mẫu.
