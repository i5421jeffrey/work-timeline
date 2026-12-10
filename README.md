# Work Timeline

以今天為中心的個人工作與專案進度管理系統。深色介面參考 Vercel 網站的純黑、黑白高對比、細線網格與 Geist 字體；不使用其品牌素材。僅參考視覺風格，仍以 GitHub Pages 發布、Supabase 儲存資料。

- 網站：<https://i5421jeffrey.github.io/work-timeline/>
- 原始碼：<https://github.com/i5421jeffrey/work-timeline>
- 下載：<https://github.com/i5421jeffrey/work-timeline/archive/refs/heads/main.zip>

## 目前能力

- 今天紅線預設置於時間軸可視區中央；跨日自動左移，工作日期不變。
- 手動水平瀏覽暫停跟隨；「今天」恢復。日／週／月尺度與縮放。
- 精簡工具列，沒有大型標題、宣傳說明或統計格，優先保留甘特圖面積。
- 固定工作名稱／OWNER／DUE DATE 欄、虛擬化工作列、滑鼠拖曳及兩端調整排程。
- 可展開／收合的一層子任務，每項有獨立長條、OWNER、狀態與期限。
- OWNER 以內建人物、機器人、貓、狗、鳥、兔、魚圖示及底色表示，懸停顯示姓名，點頭像選擇人員。
- 工作名稱、內容、狀態、優先級與 OWNER 原地編輯；完成進度自動計算，期限唯讀，逾期以紅色突出。
- 專案與 OWNER 新增、改名、封存／停用與恢復。
- 專案 DR1～DR7 階段與 ◎／○／△／× 健康狀態、DRx-y 編碼、Gate 推進確認。
- 不提供搜尋、篩選及排序控制，專案由側邊欄切換；手機提供頂部專案列。
- 主工作可拖曳至其他專案，子任務整組原子移動，保留日期、OWNER、狀態與進度，並可復原最近一次移動。
- 時間軸同時顯示日期與 ISO 年份／週次（例如 `2026 W01`），週末與平日風格相同。
- 工作異動由資料庫自動記錄；不提供手動新增進度紀錄的表單欄位。
- Supabase 電子郵件＋密碼登入、雲端持久化及列層級存取控制（RLS）。
- JSON 資料匯出，桌面與手機介面。

**未設定 Supabase 時，網站只有可操作的示範模式。示範資料只存在記憶體，重新整理後重置，不能用來儲存真實工作。** 已設定的網站先顯示登入，也能另外開啟示範；兩者完全隔離。

### 圖表直接操作

1. 按「新增工作」：立即建立今天至明天的工作長條，預設名稱「新工作」，不開啟表單。直接在左側輸入名稱，Enter 或離開欄位儲存；Escape 保留原名稱。新工作加入目前專案（全部專案時加入未分類），OWNER 預設「自己」。
2. 用滑鼠拖曳長條移動排程，或拖曳左右端調整起訖。手機可拖曳端點；鍵盤聚焦端點後使用左右方向鍵。工作編輯區沒有日期輸入欄位。
3. 點工作左側鉛筆：在固定列表的原列展開精簡編輯區，修改名稱、工作內容、OWNER、狀態與優先級；完成進度唯讀。沒有備註、工時或日期欄位，不開右側抽屜，也不把其他甘特長條往下推。靠近底部時編輯區會向上展開。
4. 點左側 `DRx-y` 編碼，或編輯區的「專案」分頁：直接在左側修改專案狀態。專案與工作獨立儲存。
5. 點主工作箭頭展開子任務與「新增子任務」，子任務各占一列並有獨立 OWNER 與期限。收合後只顯示主工作和完成數。子任務預設沿用主工作 OWNER，之後可獨立更換。
6. 主工作左側把手可拖到側邊專案（手機頂部專案列），整組移動。側邊目標會高亮；成功後按「復原」可還原最近一次專案移動。子任務不能單獨跨專案。
7. OWNER、專案管理與說明使用置中視窗，不使用右側抽屜。

### 自動進度規則

- 無子任務：已完成為 100%，其餘狀態為 0%。不從「進行中」猜測完成百分比。
- 有子任務：取直接子任務進度的等權平均，四捨五入至整數。例如 6 項完成 2 項為 33%。
- 子任務增刪或狀態改變後即重算，由 Supabase 觸發器保證，前端及示範 Store 使用同一套定義。
- 全部子任務完成只提示可以結案，主工作不會自動標記完成；未全部完成時不能結案。
- 已完成的主工作若新增或重新開啟未完成子任務，會重新開啟為「進行中」，避免完成狀態與完成率矛盾。
- 主工作排程與子任務排程各自獨立；拖曳主工作不挪動子任務期限，不會自動延伸主工作日期。
- 只支援主工作＋子任務兩層，不提供孫任務／改換主工作功能。

### DR 定義來源

依使用者提供的《DR1-DR7_專案階段與狀態編碼定義.pdf》：

- 第 2 頁：DR1 可行性評估、DR2 專案啟動、DR3 雛型展示／離線資料測試、DR4 可運作樣品／線上資料測試、DR5 試運轉／小規模試行、DR6 正式量產運行、DR7 生命週期終止／退役。
- 第 3 頁：1 ◎ 順利進行；2 ○ 執行中／待成果；3 △ 方案待決；4 × 無解法／無方向。○ 不是異常，△ 不等同於沒有方法。
- 第 4 頁：`DRx-y` 的 x 是階段，y 是健康狀態，不是子階段。
- 第 5 頁：階段不可因健康變差而倒退；推進階段需確認 Gate。記錄專案負責人、目前成果、下一步行動、目標日期；方案待決可另記候選方案及決策日期。

既有專案遷移後保持「未設定」，不從工作完成度猜測 DR。示範專案的分類只是示範，不代表真實專案成熟度。原 PDF 未放入公開 Repository。

## 本機開發

需求：Node.js 24 LTS、npm。

```sh
npm ci
cp .env.example .env
npm run dev
```

在 `.env` 設定自己的 Supabase URL 與 **publishable key**（舊專案也可使用 anon key）；沒有設定時使用示範模式。

```sh
npm test
npm run build
npx playwright install chromium webkit
npm run test:e2e
npm run preview
```

`npm test` 包含日期／狀態／示範資料測試，以及在 PGlite PostgreSQL 中執行完整 migration 的 RLS、交易與跨帳號關聯測試。PGlite 測試以模擬 `auth.uid()` 驗證資料庫規則，不等同於實際 Supabase Auth／PostgREST 連線測試。

端對端測試使用獨立、無憑證的 `dist-test` 示範建置，不讀寫真實資料；涵蓋桌面 Chromium、手機 Chromium 與 iPhone 尺寸 WebKit。這是瀏覽器模擬，不取代實機 iPhone 驗收。

## 設定新的 Supabase 專案

1. 在 <https://supabase.com/dashboard> 建立獨立專案，資料庫密碼自行保管，不放到此 Repository。
2. 在 SQL Editor 依檔名順序執行 [`202612100001_initial.sql`](supabase/migrations/202612100001_initial.sql)、[`202612100002_project_dr.sql`](supabase/migrations/202612100002_project_dr.sql)、[`202612100003_subtasks_owners.sql`](supabase/migrations/202612100003_subtasks_owners.sql)。每份只執行一次，不要在其他系統的同名資料表直接執行。**既有部署只補尚未執行的 migration，不要重跑 initial。** 第三份新增子任務、OWNER 頭像、進度觸發器及整組移動 RPC；新版前端需要它才能儲存新欄位。
3. 在 Authentication → Providers 啟用 Email。此個人版沒有公開註冊介面，建議關閉 **Allow new users to sign up**。
4. 在 Authentication → Users → Add user → Create new user 建立自己的電子郵件／密碼帳號，確認電子郵件狀態。只建立你需要的個人帳號。
5. Authentication → URL Configuration 的 Site URL 設為 `https://i5421jeffrey.github.io/work-timeline/`。目前使用密碼登入，未實作公開註冊與忘記密碼流程；密碼重設需由專案管理者處理。
6. 在 Project Settings → API／API Keys 取得 Project URL 與 publishable key（或舊 anon key）。**不要使用 secret key、service_role、資料庫密碼或個人 access token。**
7. 在 GitHub Repository → Settings → Secrets and variables → Actions → **Variables** 新增：
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
8. Repository → Settings → Pages → Source 選擇 **GitHub Actions**。
9. 在 Actions 手動執行 **Test and deploy**（或推送 main）。變數會在建置時嵌入網頁，所以變更後必須重新部署。
10. 開啟網站登入，先建立自己的專案與 OWNER，再新增工作。示範資料不會寫入雲端。

Supabase publishable／anon key 是前端公開識別資訊，不是資料保密機制；真正的保護來自登入 JWT、RLS 及同擁有者複合外鍵。本專案不需要在 GitHub 存任何管理金鑰。

### 上線後驗收

- 登入後新增工作、專案、OWNER 和子任務；重新整理確認資料仍存在。
- 在另一個瀏覽器／iPhone 登入同一帳號，重新載入應讀到相同資料。
- 以另一個測試帳號登入，不得看見第一個帳號的工作、專案、OWNER 與歷程，也不得關聯對方的主工作。
- 登出後不應顯示私人資料；示範模式只能顯示示範資料。
- 暫時斷網後儲存，應顯示錯誤並保留編輯內容；恢復網路後可重試。
- 確認 Supabase Dashboard 未出現 RLS／外鍵／RPC 錯誤。
- 更新子任務狀態，確認主工作完成率正確；拖曳至另一專案並復原，確認整組資料一致且日期／OWNER 不變。

## 時間軸規則

- 日期依瀏覽器／裝置時區顯示，底部跟隨狀態的提示文字提供當前時區；資料庫儲存 `timestamptz`。
- 紅線表示**今天 00:00**，不是此刻的時分。紅線置中是相對於「固定欄右側」的可視範圍。
- 預設提供今天前後一年，並依顯示的工作自動擴展範圍。
- 每 30 秒、視窗重新取得焦點及前景恢復時檢查日期。手動瀏覽模式不強制拉回。
- 拖曳以完整日曆日為單位，保留原本本地時分；不提供手動日期／時間輸入。ISO 週次以週一為起點，跨年使用 ISO 週所屬年份而非日曆年份。
- 已完成工作不列為逾期；完成時自動設為 100%，補入實際完成時間。
- 專案與 OWNER 封存／停用不會刪除工作，全部工作仍保留歷史資料；已封存專案不能作為拖放目標。

## 架構與後續 AI 整合

```text
React UI → Store 介面 → Supabase Auth / PostgreSQL
                     ↘ 記憶體示範 Store（獨立）
```

- `src/App.tsx`：登入、工作空間、專案切換、整組移動／復原與儲存狀態。
- `src/Gantt.tsx`：日期定位、虛擬列表、捲動、縮放與拖曳。
- `src/Dialogs.tsx`：精簡左側工作編輯、專案／OWNER 管理與置中原生 dialog 焦點管理。
- `src/Owner.tsx`：OWNER 頭像預設、底色及頭像選擇器。
- `src/tasks.ts`：子任務驗證、自動進度及 ISO 週次。
- `src/project.ts` / `src/ProjectEditor.tsx`：DR 定義、專案驗證及共用專案編輯。
- `src/time.ts`：日期換算、排程驗證及完成／逾期規則。
- `src/store.ts`：Supabase 與示範資料存取，不在元件內分散資料庫寫入。
- `supabase/migrations/`：版本化 schema、RLS、複合外鍵、原子 `save_task` RPC 及異動觸發器。

`owner_id` 是登入帳號的資料擁有者，與工作執行者 OWNER（`assignee_id`）不同。父子任務使用同帳號複合外鍵及延後檢查的同專案約束；`move_task_project` 以預期原專案比對防止過時移動／復原。`save_task` 僅寫入可見工作欄位，不會覆蓋被移除的舊資料欄位，也不允許藉一般編輯變更既有工作專案。

**舊資料保存：** 實際時間、預估工時、備註、舊進度說明與歷程仍在資料庫及 JSON 匯出內，不再出現在工作表單。第三份 migration 先將原手動完成率複製至 `legacy_progress`，再切換至自動計算；不會直接丟棄舊手動值。

未來 AI 可經過受驗證的 Edge Function／API 呼叫相同的 `save_task` RPC；一般使用者請使用自己的 JWT，由資料庫執行相同的欄位約束與資料隔離。不要讓瀏覽器或 AI 客戶端取得可繞過 RLS 的管理金鑰。對刪除與改期應設計使用者確認流程。

## 第一版限制

- 尚未接入真實 Supabase 專案前，不能宣稱雲端登入／同步已完成實際驗收。
- 無離線寫入佇列／Realtime 即時推播；其他裝置變更後請按重新載入。並行編輯以最後一次成功儲存為準。
- 新增工作會立即儲存，即使稍後取消改名，已新增的「新工作」仍保留，可從鉛筆編輯區刪除。工作與專案編輯區各自有儲存／取消，切換或關閉未儲存編輯會放棄該次草稿。
- 目前提供 JSON 匯出，不提供一鍵匯入／還原。請另設 Supabase 資料庫備份；下載檔案需自行保管。
- 沒有推播、Email 提醒、工作相依關係、多人協作、AI 或語音功能。
- 進度異動會記錄欄位前後值，但不是防竄改稽核系統。刪除工作會一併刪除歷程。
- 未做第三方品牌、字體或服務可用性保證。Geist／Geist Mono 由 Google Fonts 載入；無法載入時使用系統字體，中文使用系統中文字體。
- 本專案未指定開源授權；公開可見不代表授予任意再散布／使用的授權。
