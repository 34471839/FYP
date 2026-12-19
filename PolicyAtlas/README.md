# Policy Atlas · 本地全栈版

## Windows 安装和启动

1. 安装 Eclipse Temurin JDK 21，选择 Windows、你的 CPU 架构、JDK、MSI。普通 Intel 或 AMD 电脑选 x64。安装选项勾选 Add to PATH。下载 https://adoptium.net/temurin/releases/?version=21
2. 完整解压项目到你有写入权限的文件夹，例如 Documents 下的 PolicyAtlas。不要在压缩文件预览窗口中运行。
3. 新开 PowerShell，执行 java -version 和 javac -version。两条都应该显示 21 或以上，建议同一版本。
4. 双击 start-windows.bat。也可以在项目根目录的 PowerShell 运行 .\start-windows.bat。首次启动自动编译 Java 并建立数据库。
5. 控制台出现 Policy Atlas is ready 后，打开 http://127.0.0.1:8080/ 。保持控制台开启。用 Ctrl+C 停止服务器。
6. 8080 被占用时，改用 .\start-windows.bat 8090 并打开 http://127.0.0.1:8090/ 。同一数据库只允许一个程序进程使用。macOS/Linux 用 sh start.sh 或 sh start.sh 8090。

依赖只有完整的 JDK 21 和桌面浏览器。JavaScript 由浏览器运行。H2 JDBC 驱动已经在 lib 里。无需 npm、Python、Maven、Docker、外部数据库服务或 API 密钥。启动后在本机离线运行。这个项目使用内置 Java HTTP Server 和原生浏览器 JavaScript。

## IntelliJ IDEA 开发

File → Open 选择含 start-windows.bat 的 PolicyAtlas 文件夹。File → Project Structure → Project SDK 选择 21，右键 backend → Mark Directory as → Sources Root。在 Project Structure → Libraries 添加 lib/h2-2.3.232.jar 到当前模块。运行 AtlasServer.main，Working directory 设置成项目根目录。最简单的方式是直接在 IntelliJ 的 Terminal 使用上述启动脚本。编辑 Java 后重启，编辑前端后用 Ctrl+F5 刷新。只打开 index.html 将无法连接 API。

## 三分钟验收

1. 首次打开会从第 1 天自动运行。点击 New town 创建暂停在第 1 天的新城镇，记录 Town 编号。
2. 按 Branch 创建独立副本。保持暂停，将补贴设为 RM30，每日公立名额设为 120，按 Apply policy。确认显示 Day 2，然后按 Go to day 56。
3. 补贴方案累计就诊应为 8,225 人次，政府补贴 RM105,600。Export daily CSV 包含两种情境，每天两行。
4. Saved towns 选择第 1 步的原城镇，跳到第 56 天。默认政策累计就诊 6,394 人次。输入 1739 按 Find，时间线显示第 46 天进入公立队列、第 50 天死亡和第 52 天安葬。对照组只存每日指标，个人面板的 Original 表示同一人在默认政策中的当天状态。
5. 关闭并重新启动服务器，页面自动恢复编号最新的城镇，停在上次保存的模拟日。Saved towns 可以重新打开旧城镇。日期内的街道动画从 08:30 重新播放。
6. 右上角 Research lab 打开地区研究版。点击 Run simulation 执行 30 组基准和政策配对实验。页面左上角可返回城镇。

## 源码导读

- frontend/index.html、town.css 负责城镇布局和样式。map-town.js 绘制地图和居民活动。town.js 监听操作、请求 API、同步时钟和更新数字。
- backend/AtlasServer.java 是整个网站的入口，提供静态文件及研究版 API，启动城镇时钟。TownController.java 校验 API 请求。TownService.java 控制模拟、分支、重放和保存。TownEngine.java 负责居民、队列、收费、补贴和健康状态。TownRepository.java 使用 JDBC 预编译语句连接 H2。Json.java 编码响应。
- database/schema.sql 建表。town_run 存运行编号、父分支、种子和日期。policy_change 存每个生效日的设置。daily_metric 存基准及政策累计指标，waiting 是当日值。resident_event 存政策组个人经历。data/atlas.mv.db 是自动生成的数据库。备份请先停止服务器，再复制整个 data 文件夹。不要把数据库、build 或个人记录提交至 Git。
- 要查看表，先停止服务器，在根目录 PowerShell 运行下面一行。进入 Shell 后可粘贴 database/examples.sql 的查询，输入 exit 离开。

```powershell
java -cp ".\lib\*" org.h2.tools.Shell -url "jdbc:h2:./data/atlas;IFEXISTS=TRUE" -user sa -password ""
```

## API 和代码连接

GET /api/town/state?known=-1 返回当前日期、已生效政策、基准指标、居民年龄和非健康状态记录。浏览器每 800 ms 携带上次的 revision 再查询，状态没变时只返回时钟等小量信息。地图数组使用从 0 开始的索引。对外居民 ID 和数据库从 1 开始。
POST /api/town/command 使用 URLSearchParams 表单，带 X-Atlas-Request 请求头，值为 1。所有命令包含 run、revision 和 action。policy 另带 voucher 与 slots，jump 和 open 带 target，speed 带 speed。其他操作为 pause、play、new、fork。过期版本返回 409。当前用户在同一天多次 Apply 时，下一天使用最后一次设置。
GET /api/town/runs 获取存档。GET /api/town/resident?run=1&id=1739 获取资金和经历。GET /api/town/daily.csv?run=1 导出数据。研究版经 frontend/service.js 连接 /api/runs，调用 backend/Model.java、Facility.java、Inputs.java、Config.java 和两个 TSV 参数文件。TraceCitizen.java 用来从命令行调试单个研究版居民。

## 模型和范围

单机、单个共享活动城镇。多个标签页控制同一运行。每座城镇包含 10,000 名虚拟居民，固定种子 1001。每秒推进一个模拟小时，最多 365 天。暂停时仍可查看资料。8 秒没有收到页面轮询会自动暂停。跳日后暂停。Branch 复制已完成日期的政策轨迹，尚未到生效日的改动留在原城镇。按天提交数据库事务。恢复时以相同代码、种子、政策历史重新计算。改动模型或参数前应备份数据库，并用新的数据目录开始实验。
城镇采用教学假设。每天先补充医疗资金，再判定患病、病情进展和求医选择，按患病时间排序分配公私立名额，同一天患病用固定随机顺序。私人每天 64 个名额，费用 RM35，补贴针对所有成功完成私人就诊的人。公立自付 RM0。金额统计只包括模拟补贴和患者自付，不包含扩充公立名额的成本。个人生活动画用于展示当天活动，交通和行走时间未进入队列计算。死亡和恢复机制为虚构情境。实际医疗政策效果需要独立数据验证。
研究版和城镇版在同一站点内使用各自的模型。研究版使用区域输入、连续时间事件调度及 30 组配对实验，结果和情境保存在浏览器本地，可导出。研究版的 Model guide 记录参数和局限，已有校准未达到六项 NHMS 目标。地图及研究结果均用于教学探索。
