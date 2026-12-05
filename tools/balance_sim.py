# バランス試算用の簡易シミュレーター（docs/01_research.md §4 の記録元）
# 使い方: python3 tools/balance_sim.py
import math
# モデル: 攻撃力Lvを上げて敵を倒し、10体でステージクリア
COST_BASE, COST_R = 5, 1.09     # 強化コスト = 5 * 1.09^Lv
HP_BASE, HP_R     = 4, 1.13    # 敵HP = 10 * 1.13^stage
GOLD_BASE, GOLD_R = 2, 1.11     # 撃破ゴールド = 2 * 1.11^stage
def atk(lv):  # Lv比例 + 25Lvごとに×2（マイルストーン）
    return lv * 2 ** (lv // 25)
t=0; lv=1; gold=12; stage=1; kills=0; last_buy=0; gaps=[]; log=[]
dt=0.1; hp=HP_BASE
while t<3600 and stage<=120:
    hp -= atk(lv)*dt
    if hp<=0:
        gold += GOLD_BASE*GOLD_R**stage; kills+=1
        if kills==10: log.append((stage,t,lv)); stage+=1; kills=0
        hp = HP_BASE*HP_R**stage
    c = COST_BASE*COST_R**lv
    while gold>=c:
        gold-=c; lv+=1; gaps.append(t-last_buy); last_buy=t; c=COST_BASE*COST_R**lv
    t+=dt
prev=0
print("stage  到達(秒)  ステージ所要(秒)  攻撃Lv")
for s,tt,l in log:
    if s%10==0 or s<=3: print(f"{s:5d} {tt:9.0f} {tt-prev:12.1f} {l:10d}")
    prev=tt if s%10==0 or s<=3 else prev
print("最終stage", stage, "時間", round(t))
import statistics
for a,b in [(0,60),(60,300),(300,900),(900,3600)]:
    g=[x for x,tt in zip(gaps,[sum(gaps[:i+1]) for i in range(len(gaps))]) if a<=tt<b]
    if g: print(f"{a}-{b}s: 強化{len(g)}回 平均間隔{statistics.mean(g):.1f}s 最大{max(g):.1f}s")
