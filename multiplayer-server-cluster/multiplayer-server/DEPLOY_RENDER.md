# Triển khai Master + Worker trên Render (Singapore, gói Free)

```
Người chơi (TurboWarp)
      │  1) FIND_MATCH
      ▼
  MASTER  ffbot-master  ◄── HEARTBEAT mỗi 5 s ── WORKER 1 (ffbot-worker-1)
      │                  ◄── HEARTBEAT mỗi 5 s ── WORKER 2 (ffbot-worker-2)
      │  2) REDIRECT {workerUrl, roomId, action}
      ▼
Người chơi tự đóng kết nối Master và mở kết nối thẳng tới Worker (extension làm tự động)
```
Master không chứa phòng/bot nên rất nhẹ. Worker chạy phòng + 40 bot. Mỗi Worker tối đa 4 phòng (bảo vệ 512 MB RAM).

## Bước 1 – chuẩn bị 1 chuỗi bí mật
Tạo chuỗi ngẫu nhiên dài (≥ 32 ký tự), ví dụ chạy `openssl rand -hex 24`. Đây là `CLUSTER_SECRET`, **cả Master và mọi Worker phải dùng đúng chuỗi này**. Không gửi chuỗi này cho người chơi và không đưa vào file .sb3.

## Bước 2 – tạo 3 dịch vụ (cách nhanh: Blueprint)
1. Đẩy thư mục `multiplayer-server/` (có `render.yaml`) lên GitHub.
2. Render → **New → Blueprint** → chọn repo → Render đọc `render.yaml` và tạo `ffbot-master`, `ffbot-worker-1`, `ffbot-worker-2` (region Singapore, plan Free).
3. Render hỏi giá trị `CLUSTER_SECRET` cho từng dịch vụ → dán **cùng một chuỗi** vào cả 3.
4. Đợi 3 dịch vụ báo *Live*.

**Cách thủ công (nếu không dùng Blueprint):** tạo 3 *Web Service* từ cùng repo, Root Directory `multiplayer-server`, Build `npm install --omit=dev`, Region **Singapore**, Instance **Free**.
Dịch vụ Master: Start `npm run start:master`. Hai Worker: Start `npm start`.

## Bước 3 – biến môi trường
| Dịch vụ | Biến | Giá trị |
|---|---|---|
| Master | `CLUSTER_SECRET` | chuỗi bí mật |
| Master | `MAX_ROOMS_PER_WORKER` | `4` |
| Mỗi Worker | `CLUSTER_SECRET` | **cùng** chuỗi bí mật |
| Mỗi Worker | `MASTER_URL` | `wss://ffbot-master.onrender.com` (địa chỉ thật của Master, đổi `https`→`wss`) |
| Mỗi Worker | `PUBLIC_WS_URL` | `wss://ffbot-worker-1.onrender.com` (địa chỉ thật của chính Worker đó). Nếu bỏ trống, Worker dùng `RENDER_EXTERNAL_URL` do Render tự cấp. |
| Mỗi Worker | `MAX_ROOMS` | `4` |

Nếu tên dịch vụ bị trùng nên Render đặt tên khác (ví dụ `ffbot-master-x1y2.onrender.com`), phải sửa `MASTER_URL`/`PUBLIC_WS_URL` cho khớp.

Muốn thêm Worker 3, 4...: nhân đôi khối `ffbot-worker-2` trong `render.yaml` (đổi tên + `PUBLIC_WS_URL`). Chạy 2–3 tài khoản Render khác nhau cũng được: mỗi tài khoản tạo 1 Worker, `MASTER_URL` trỏ về cùng Master và dùng cùng `CLUSTER_SECRET`.

## Bước 4 – kiểm tra
- Mở `https://ffbot-master.onrender.com/health` → thấy `OK`.
- Mở `https://ffbot-master.onrender.com/status` → thấy danh sách Worker (url, rooms, players, rssMb). Sau ~10 s phải thấy cả 2 Worker. Nếu rỗng: sai `CLUSTER_SECRET`, sai `MASTER_URL` hoặc Worker chưa thức.
- Mở `https://ffbot-worker-1.onrender.com/health` → `OK`.

## Bước 5 – chống ngủ (Free ngủ sau 15 phút không có request)
Tạo monitor UptimeRobot (HTTP, 5 phút) cho: Master `/health` và từng Worker `/health`. Worker còn tự gửi HEARTBEAT cho Master nên Master không ngủ khi có Worker; Worker vẫn cần ping riêng.
Worker nào ngủ sẽ **mất heartbeat > 15 s và bị Master bỏ qua**; khi thức dậy nó tự đăng ký lại.

## Bước 6 – dùng trong TurboWarp
Nạp bản `ffbot-network-extension.js` mới (tích *Run without sandbox*), rồi dùng khối:
`find match via master [wss://ffbot-master.onrender.com] as [tên] avatar [0] mode [create|quick] friend room code [ ]`
- để trống mã phòng + `create`: tạo phòng mới trên Worker rảnh nhất.
- để trống mã phòng + `quick`: vào phòng đang chờ còn chỗ, nếu không có thì tạo phòng mới.
- nhập mã phòng bạn bè: Master tìm đúng Worker đang chứa phòng đó.
Sau khi nhận REDIRECT, extension tự mở kết nối tới Worker rồi tự `create room` / `join room`; các khối cũ (`room code`, `player count`, `start match`...) dùng y như trước. Khối `current worker url` cho biết đang ở Worker nào. Khối `connect to ...` cũ vẫn dùng được để nối thẳng một Worker.

**Triển khai theo thứ tự: Worker/Master mới trước, rồi mới phát bản extension mới.** Extension mới gửi thêm `compact` và `ts`; server cũ sẽ từ chối các trường này.

## Lỗi thường gặp
| Lỗi (`last error`) | Nguyên nhân |
|---|---|
| `NO_WORKER` | không Worker nào đang gửi heartbeat (đang ngủ/sai secret/sai MASTER_URL) |
| `NO_CAPACITY` | mọi Worker đã đủ `MAX_ROOMS_PER_WORKER` phòng hoặc RAM > 440 MB; thêm Worker |
| `ROOM_NOT_FOUND` | mã phòng sai/đã đóng (Worker báo phòng mới cho Master ngay khi tạo; extension tự thử lại 3 lần cách nhau 2 s trước khi báo lỗi) |
| `MASTER_UNREACHABLE` | Master không phản hồi sau ~75 s |
| `INSECURE_URL_USE_WSS` | dùng `ws://` trên trang https; hãy dùng `wss://` |
