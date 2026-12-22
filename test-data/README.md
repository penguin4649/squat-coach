# 測試用的真人骨架資料

這裡只有身體關鍵點的座標，沒有影像。用 `tools/trace.mjs` 跑正式頁同一個模型產生。

| 檔案 | 來源 | 授權 | 片段 |
|---|---|---|---|
| `living-room-7-reps.json` | [Squat-Analysis-using-YOLO](https://github.com/ammarali2004/Squat-Analysis-using-YOLO/tree/17e00323c3e0904a7b8f37a6b359b55d22c88266) 的 `test_videos/test.webm` | Apache-2.0 | 全部 |
| `gym-upright-phone-2-reps.json` | 同上，`test_videos/squat.mp4` | Apache-2.0 | 6.5 秒之後 |
| `studio-4-reps.json` | [Squat-Pose-Detection](https://github.com/Didudocl/Squat-Pose-Detection/tree/608fdc7e464d5368516adc227f9e01dbc3ed18ae) 的 `videos/example2.mp4` | MIT | 21.5 秒之後 |
| `living-room-heels-raised-2-reps.json` | 第一段影片的 2.0–5.9 秒，用影像變形把腳跟抬高小腿長的 18%，再重新辨識 | Apache-2.0 | 不是真的離地動作 |
