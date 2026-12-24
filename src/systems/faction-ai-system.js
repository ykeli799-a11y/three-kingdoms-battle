import { calculateCityEconomy } from "./economy-system.js";

/**
 * Plan one faction's deterministic quarterly governance orders.
 * The planner is pure: it never changes the supplied game state.
 */
export function planFactionOrders(state, factionId, economyRules, developmentRules, aiRules) {
  if (!state || !Array.isArray(state.cities) || !Array.isArray(state.factions)) {
    return { ok: false, error: "INVALID_AI_STATE", orders: [], decisions: [] };
  }
  if (!factionId || !state.factions.some((faction) => faction.id === factionId)) {
    return { ok: false, error: "AI_FACTION_NOT_FOUND", orders: [], decisions: [] };
  }
  if (factionId === state.playerFactionId) {
    return { ok: true, factionId, orders: [], decisions: [], skipped: "PLAYER_CONTROLLED_FACTION" };
  }
  if (aiRules?.schemaVersion !== 1 || developmentRules?.schemaVersion !== 1) {
    return { ok: false, error: "INVALID_AI_RULES", orders: [], decisions: [] };
  }

  const candidates = [];
  for (const city of state.cities) {
    if (city.ownerFactionId !== factionId) continue;
    const economy = calculateCityEconomy(city, economyRules);
    if (!economy.ok) return { ok: false, error: "INVALID_AI_CITY_ECONOMY", cityId: city.id, orders: [], decisions: economy.details };

    if (!city.governorGeneralId && Array.isArray(city.generalIds) && Array.isArray(state.generals)) {
      const governorCandidates = state.generals
        .filter((general) =>
          city.generalIds.includes(general.id) &&
          general.factionId === factionId &&
          general.location?.type === "city" &&
          general.location.id === city.id &&
          general.status === "available" &&
          !general.isRuler
        )
        .sort((left, right) =>
          (right.stats?.politics ?? 0) - (left.stats?.politics ?? 0) ||
          (right.stats?.leadership ?? 0) - (left.stats?.leadership ?? 0) ||
          left.id.localeCompare(right.id)
        );
      if (governorCandidates.length > 0) {
        const governor = governorCandidates[0];
        candidates.push({
          priority: 90,
          cityId: city.id,
          order: { type: "APPOINT_GOVERNOR", cityId: city.id, generalId: governor.id },
          reason: "城池尚無太守，任命政治能力較高的在城武將",
          estimatedCost: { gold: 0, food: 0 }
        });
      }
    }

    const garrison = Object.values(city.garrison || {}).reduce((sum, count) => sum + count, 0);
    const targetGarrison = Math.floor(city.population * aiRules.targetGarrisonPopulationRate);
    const recruitment = aiRules.maxRecruitmentPerCity;
    const affordableGold = Math.floor(Math.max(0, city.gold - aiRules.goldReserve) / economyRules.recruitment.goldPerTroop);
    const affordableFood = Math.floor(Math.max(0, city.food - aiRules.foodReserve) / economyRules.recruitment.foodPerTroop);
    const populationLimit = Math.floor(city.population * economyRules.recruitment.maxPopulationRate);
    const recruitCount = Math.min(
      Math.max(0, targetGarrison - garrison),
      recruitment,
      economyRules.recruitment.maxTroopsPerTurn,
      populationLimit,
      affordableGold,
      affordableFood
    );

    if (city.publicOrder < aiRules.lowPublicOrderThreshold) {
      const rule = developmentRules.developments.publicOrder;
      if (city.gold >= rule.goldCostPerLevel) {
        candidates.push({
          priority: 80, cityId: city.id,
          order: { type: "RESTORE_PUBLIC_ORDER", cityId: city.id, levels: 1 },
          reason: "民心低落，優先恢復治安與民心",
          estimatedCost: { gold: rule.goldCostPerLevel, food: 0 }
        });
        continue;
      }
    }

    if (economy.projected.food < aiRules.lowFoodThreshold && city.agriculture < developmentRules.developments.agriculture.maximum) {
      const rule = developmentRules.developments.agriculture;
      if (city.gold >= rule.goldCostPerLevel + aiRules.goldReserve) {
        candidates.push({
          priority: 70, cityId: city.id,
          order: { type: "DEVELOP_AGRICULTURE", cityId: city.id, levels: 1 },
          reason: "糧食儲備偏低，擴充農業",
          estimatedCost: { gold: rule.goldCostPerLevel, food: 0 }
        });
        continue;
      }
    }

    if (economy.projected.gold < aiRules.lowGoldThreshold && city.commerce < developmentRules.developments.commerce.maximum) {
      const rule = developmentRules.developments.commerce;
      if (city.gold >= rule.goldCostPerLevel + aiRules.goldReserve) {
        candidates.push({
          priority: 60, cityId: city.id,
          order: { type: "DEVELOP_COMMERCE", cityId: city.id, levels: 1 },
          reason: "財政收入不足，發展商業",
          estimatedCost: { gold: rule.goldCostPerLevel, food: 0 }
        });
      }
    }

    if (recruitCount >= aiRules.minimumRecruitment) {
      candidates.push({
        priority: 50,
        cityId: city.id,
        order: { type: "RECRUIT_TROOPS", cityId: city.id, troopType: "infantry", count: recruitCount },
        reason: "補足城池常備兵力",
        estimatedCost: { gold: recruitCount * economyRules.recruitment.goldPerTroop, food: recruitCount * economyRules.recruitment.foodPerTroop }
      });
    }
  }

  candidates.sort((a, b) => b.priority - a.priority || a.cityId.localeCompare(b.cityId));
  const selected = candidates.slice(0, aiRules.maxOrdersPerFaction);
  return {
    ok: true,
    factionId,
    orders: selected.map((item) => item.order),
    decisions: selected.map(({ priority, cityId, order, reason, estimatedCost }) => ({
      priority, cityId, order, reason, estimatedCost
    }))
  };
}
