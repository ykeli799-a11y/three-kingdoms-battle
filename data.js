// 三國無雙戰術版 - 資料設定檔 (可自由擴充新武將與新地圖)
window.SANGUO_DATA = {
  // 武將與部隊資料庫 (lead:統率, war:武力, int:智力, type: hero|spear|cavalry|archer)
  generals: [
    // 蜀漢陣營 (faction: 'shu')
    { id: 'liu_bei', name: '劉備', faction: 'shu', role: 'commander', groupId: 'shu_command', type: 'hero', lead: 88, war: 75, int: 80, troops: 500, skill: '仁德鼓舞', skillType: 'morale', gx: 2, gy: 7 },
    { id: 'guan_yu', name: '關羽', faction: 'shu', role: 'deputy', groupId: 'shu_command', type: 'cavalry', lead: 95, war: 97, int: 76, troops: 450, skill: '青龍偃月斬', skillType: 'cleave', gx: 3, gy: 4 },
    { id: 'zhang_fei', name: '張飛', faction: 'shu', role: 'deputy', groupId: 'shu_command', type: 'spear', lead: 86, war: 98, int: 45, troops: 550, skill: '燕人咆哮', skillType: 'roar', gx: 3, gy: 10 },
    { id: 'zhuge_liang', name: '諸葛亮', faction: 'shu', role: 'deputy', groupId: 'shu_command', type: 'archer', lead: 92, war: 38, int: 100, troops: 500, skill: '八陣火計', skillType: 'fire', gx: 1, gy: 7 },

    // 曹魏/群雄敵軍陣營 (faction: 'wei')
    { id: 'lu_bu', name: '呂布', faction: 'wei', role: 'commander', groupId: 'wei_command', type: 'cavalry', lead: 87, war: 100, int: 32, troops: 600, skill: '無雙亂舞', skillType: 'cleave', gx: 20, gy: 7 },
    { id: 'zhang_liao', name: '張遼', faction: 'wei', role: 'deputy', groupId: 'wei_command', type: 'cavalry', lead: 93, war: 92, int: 78, troops: 450, skill: '威震逍遙津', skillType: 'roar', gx: 19, gy: 4 },
    { id: 'xu_huang', name: '徐晃', faction: 'wei', role: 'deputy', groupId: 'wei_command', type: 'spear', lead: 89, war: 90, int: 72, troops: 500, skill: '長驅直入', skillType: 'morale', gx: 19, gy: 10 },
    { id: 'jia_xu', name: '賈詡', faction: 'wei', role: 'deputy', groupId: 'wei_command', type: 'archer', lead: 84, war: 42, int: 97, troops: 450, skill: '毒士火計', skillType: 'fire', gx: 21, gy: 7 }
  ],

  // 戰場地圖資料庫 (0:山道平地, 1:不可通行山壁, 3:樹林隱蔽, 4:高地加成)
  maps: {
    hulao_pass: {
      name: '虎牢關峽谷之戰',
      cols: 24,
      rows: 15,
      shuPool: { deployed: 2000, reserve: 1000, wounded: 0, campGx: 1, campGy: 7 },
      weiPool: { deployed: 2000, reserve: 1000, wounded: 0, campGx: 22, campGy: 7 },
      grid: [
        [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
        [1,0,0,0,0,1,1,0,0,0,0,0,0,0,0,0,1,1,0,0,0,0,0,1],
        [1,0,3,3,0,0,0,0,4,4,0,0,0,4,4,0,0,0,0,3,3,0,0,1],
        [1,0,3,0,0,1,1,0,0,0,0,1,0,0,0,0,1,1,0,0,3,0,0,1],
        [1,0,0,0,0,1,1,1,0,0,1,1,1,0,0,1,1,1,0,0,0,0,0,1],
        [1,0,0,0,0,0,0,0,0,3,0,0,0,3,0,0,0,0,0,0,0,0,0,1],
        [1,0,0,4,0,1,1,0,0,0,0,0,0,0,0,0,1,1,0,4,0,0,0,1],
        [1,0,0,0,0,1,1,0,0,4,0,0,0,4,0,0,1,1,0,0,0,0,0,1],
        [1,0,0,4,0,1,1,0,0,0,0,0,0,0,0,0,1,1,0,4,0,0,0,1],
        [1,0,0,0,0,0,0,0,0,3,0,0,0,3,0,0,0,0,0,0,0,0,0,1],
        [1,0,0,0,0,1,1,1,0,0,1,1,1,0,0,1,1,1,0,0,0,0,0,1],
        [1,0,3,0,0,1,1,0,0,0,0,1,0,0,0,0,1,1,0,0,3,0,0,1],
        [1,0,3,3,0,0,0,0,4,4,0,0,0,4,4,0,0,0,0,3,3,0,0,1],
        [1,0,0,0,0,1,1,0,0,0,0,0,0,0,0,0,1,1,0,0,0,0,0,1],
        [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1]
      ],
      bases: [
        { id: 'shu_hq', name: '蜀軍本陣', gx: 1, gy: 7, owner: 'shu', isHq: true },
        { id: 'north_cp', name: '北道據點', gx: 11, gy: 2, owner: 'wei', isHq: false },
        { id: 'mid_cp', name: '虎牢中關', gx: 11, gy: 7, owner: 'wei', isHq: false },
        { id: 'south_cp', name: '南谷據點', gx: 11, gy: 12, owner: 'wei', isHq: false },
        { id: 'wei_hq', name: '虎牢大營', gx: 22, gy: 7, owner: 'wei', isHq: true }
      ]
    }
  }
};