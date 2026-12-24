function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function failure(error, details = []) {
  return { ok: false, error, details };
}

/**
 * Appoint a general already stationed in the controlled city as its governor.
 * The game intentionally has no stat threshold for this appointment.
 */
export function appointGovernor(city, generals, generalId) {
  if (!isRecord(city) || typeof city.id !== "string") return failure("INVALID_CITY");
  if (!Array.isArray(generals)) return failure("INVALID_GENERAL_LIST");
  if (!city.ownerFactionId) return failure("CITY_NOT_CONTROLLED");
  if (!Array.isArray(city.generalIds)) return failure("INVALID_CITY_ROSTER");

  const general = generals.find((item) => item.id === generalId);
  if (!general) return failure("GENERAL_NOT_FOUND");
  if (!city.generalIds.includes(generalId)) return failure("GENERAL_NOT_IN_CITY");
  if (general.location?.type !== "city" || general.location.id !== city.id) {
    return failure("GENERAL_LOCATION_MISMATCH");
  }
  if (general.factionId !== city.ownerFactionId) return failure("GENERAL_FACTION_MISMATCH");
  if (!["available", "assigned"].includes(general.status)) return failure("GENERAL_NOT_AVAILABLE");

  const nextCity = { ...city, generalIds: [...city.generalIds], governorGeneralId: generalId };
  const nextGenerals = generals.map((item) => {
    if (item.id === city.governorGeneralId && item.id !== generalId) {
      return { ...item, officeId: null, status: "available" };
    }
    if (item.id === generalId) return { ...item, officeId: "governor", status: "assigned" };
    return { ...item };
  });
  return {
    ok: true,
    city: nextCity,
    generals: nextGenerals,
    result: {
      type: "APPOINT_GOVERNOR",
      cityId: city.id,
      generalId,
      replacedGeneralId: city.governorGeneralId ?? null
    }
  };
}

/**
 * Transfer an officer between two friendly city rosters.
 * A city post is vacated when its holder leaves; army/prisoner movement is
 * handled by the corresponding military/capture systems.
 */
export function moveGeneralBetweenCities(cities, generals, generalId, fromCityId, toCityId) {
  if (!Array.isArray(cities) || !Array.isArray(generals)) return failure("INVALID_PERSONNEL_STATE");
  if (fromCityId === toCityId) return failure("SAME_DESTINATION");
  const fromIndex = cities.findIndex((city) => city.id === fromCityId);
  const toIndex = cities.findIndex((city) => city.id === toCityId);
  if (fromIndex < 0 || toIndex < 0) return failure("CITY_NOT_FOUND");

  const fromCity = cities[fromIndex];
  const toCity = cities[toIndex];
  if (!fromCity.ownerFactionId || fromCity.ownerFactionId !== toCity.ownerFactionId) {
    return failure("DESTINATION_NOT_FRIENDLY");
  }
  if (!Array.isArray(fromCity.generalIds) || !Array.isArray(toCity.generalIds)) {
    return failure("INVALID_CITY_ROSTER");
  }
  const general = generals.find((item) => item.id === generalId);
  if (!general) return failure("GENERAL_NOT_FOUND");
  if (!fromCity.generalIds.includes(generalId)) return failure("GENERAL_NOT_IN_ORIGIN_CITY");
  if (toCity.generalIds.includes(generalId)) return failure("GENERAL_ALREADY_IN_DESTINATION");
  if (general.location?.type !== "city" || general.location.id !== fromCityId) {
    return failure("GENERAL_LOCATION_MISMATCH");
  }
  if (general.factionId !== fromCity.ownerFactionId) return failure("GENERAL_FACTION_MISMATCH");
  if (!["available", "assigned"].includes(general.status)) return failure("GENERAL_NOT_AVAILABLE");

  const nextCities = cities.map((city, index) => {
    if (index === fromIndex) {
      return {
        ...city,
        generalIds: city.generalIds.filter((id) => id !== generalId),
        governorGeneralId: city.governorGeneralId === generalId ? null : city.governorGeneralId
      };
    }
    if (index === toIndex) return { ...city, generalIds: [...city.generalIds, generalId] };
    return { ...city };
  });
  const nextGenerals = generals.map((item) => item.id === generalId
    ? { ...item, location: { type: "city", id: toCityId }, officeId: null, status: "available" }
    : { ...item });
  return {
    ok: true,
    cities: nextCities,
    generals: nextGenerals,
    result: {
      type: "MOVE_GENERAL",
      generalId,
      fromCityId,
      toCityId,
      vacatedGovernor: fromCity.governorGeneralId === generalId
    }
  };
}
