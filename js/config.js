/* 运行时配置（部署后填写） */
window.KD_CONFIG = {
  appName: '知识岛大冒险',
  // 腾讯云 CloudBase → 云函数 leaderboard 的 HTTP 访问地址。
  // 例如："https://<你的环境ID>.service.tcloudbase.com/leaderboard"
  // 留空时：排行榜自动降级为"仅本机成绩"，其余功能完全正常。
  cloudbase: {
    leaderboardUrl: ''
  },
  // 答题音效（可关）
  sound: true
};
