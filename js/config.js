/* 运行时配置 */
window.KD_CONFIG = {
  appName: '知识岛大冒险',
  // 腾讯云 CloudBase → 云函数 leaderboard 的 HTTP 网关地址（POST JSON）
  // 留空时：排行榜自动降级为"仅本机成绩"，其余功能完全正常。
  cloudbase: {
    leaderboardUrl: 'https://surprised-mandrill-d9cqo3d7ba741-1255925546.ap-shanghai.app.tcloudbase.com/api/leaderboard'
  },
  // 答题音效（可关）
  sound: true
};
