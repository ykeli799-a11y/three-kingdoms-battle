import { calculateCityEconomy } from "./economy-system.js";

/**
 * Plan one faction's deterministic quarterly governance orders.
 * The planner is pure: it never changes the supplied game state.
 */
export function planFactionOrders(state, factionId, economyRules, developmentRules, aiRules, militaryRules = null, movementRules = null, worldMap = null) {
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

    if (militaryRules?.schemaVersion === 1 && movementRules?.schemaVersion === 1 && worldMap &&
        Array.isArray(city.generalIds) && Array.isArray(state.generals) && city.nodeId) {
      const armyAlreadyAtCity = (state.armies || []).some((army) =>
        army.factionId === factionId &&
        army.currentNodeId === city.nodeId &&
        !["destroyed", "disbanded"].includes(army.status)
      );
      if (!armyAlreadyAtCity) {
        const appointedThisQuarter = candidates.find((candidate) =>
          candidate.cityId === city.id && candidate.order.type === "APPOINT_GOVERNOR"
        )?.order.generalId ?? null;
        const availableOfficers = state.generals
          .filter((general) =>
            city.generalIds.includes(general.id) &&
            general.id !== appointedThisQuarter &&
            general.factionId === factionId &&
            general.location?.type === "city" &&
            general.location.id === city.id &&
            general.status === "available" &&
            Number.isSafeInteger(general.stats?.leadership)
          )
          .sort((left, right) =>
            (right.stats.leadership - left.stats.leadership) ||
            ((right.stats.war ?? 0) - (left.stats.war ?? 0)) ||
            left.id.localeCompare(right.id)
          );
        const commander = availableOfficers[0];
        if (commander) {
          const officeBonus = commander.officeId
            ? (militaryRules.officeTroopLimitBonus?.[commander.officeId] ?? 0)
            : 0;
          const commandLimit = commander.stats.leadership * militaryRules.troopsPerLeadershipPoint + officeBonus;
          const infantry = city.garrison?.infantry ?? 0;
          const cavalry = city.garrison?.cavalry ?? 0;
          let troopCount = Math.min(
            aiRules.armyMaxTroops,
            commandLimit,
            infantry + cavalry
          );
          const availableFood = Math.max(0, city.food - aiRules.armyFoodReserve);
          const foodDays = Math.min(aiRules.armyFoodDays, movementRules.daysPerTurn);
          const foodRate = movementRules.foodPer1000TroopsPerDay;
          while (troopCount >= aiRules.armyMinimumTroops &&
            Math.ceil(troopCount / 1000 * foodRate) * foodDays > availableFood) {
            troopCount -= 100;
          }
          if (troopCount >= aiRules.armyMinimumTroops) {
            const infantryCount = Math.min(infantry, troopCount);
            const cavalryCount = Math.min(cavalry, troopCount - infantryCount);
            const troopAllocation = {};
            if (infantryCount > 0) troopAllocation.infantry = infantryCount;
            if (cavalryCount > 0) troopAllocation.cavalry = cavalryCount;
            const actualTroops = infantryCount + cavalryCount;
            const foodToLoad = Math.ceil(actualTroops / 1000 * foodRate) * foodDays;
            const deputies = availableOfficers.slice(1, 3).map((general) => general.id);
            candidates.push({
              priority: 85,
              cityId: city.id,
              order: {
                type: "CREATE_ARMY",
                armyId: "army_ai_" + factionId + "_" + city.id + "_" + (state.turn?.turnNumber ?? 1),
                cityId: city.id,
                commanderGeneralId: commander.id,
                deputyGeneralIds: deputies,
                troopAllocation,
                foodToLoad
              },
              reason: "依現有駐軍、將領統率與糧食儲備編成出征軍",
              estimatedCost: { gold: 0, food: foodToLoad },
              troopCount: actualTroops
            });
          }
        }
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
