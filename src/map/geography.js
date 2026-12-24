/**
 * World geography graph and route search.
 *
 * Historical place/route records are supplied as data. This module does not
 * invent cities, coordinates, roads, passes, or distances.
 */

const NODE_TYPES = new Set(["city", "pass", "river_crossing", "landmark"]);
const EVIDENCE_TYPES = new Set([
  "historical_attested",
  "geographic_reconstruction",
  "gameplay_connection"
]);
const CONFIDENCE_LEVELS = new Set(["high", "medium", "low"]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function validateSourceRefs(sourceRefs, path, errors) {
  if (!Array.isArray(sourceRefs) || sourceRefs.length === 0) {
    errors.push(`${path} must contain at least one source reference.`);
    return;
  }

  sourceRefs.forEach((source, index) => {
    const sourcePath = `${path}[${index}]`;
    if (!isRecord(source)) {
      errors.push(`${sourcePath} must be an object.`);
      return;
    }
    if (!isNonEmptyString(source.sourceId)) {
      errors.push(`${sourcePath}.sourceId is required.`);
    }
    if (!isNonEmptyString(source.title)) {
      errors.push(`${sourcePath}.title is required.`);
    }
    if (!isNonEmptyString(source.url)) {
      errors.push(`${sourcePath}.url is required.`);
    }
  });
}

/**
 * Validate the normalized world map data contract.
 * Returns all discovered errors instead of stopping at the first one.
 */
export function validateWorldMap(worldMap) {
  const errors = [];

  if (!isRecord(worldMap)) {
    return { valid: false, errors: ["worldMap must be an object."] };
  }

  if (worldMap.schemaVersion !== 1) {
    errors.push("schemaVersion must equal 1.");
  }

  if (worldMap.coordinateSystem !== "WGS84") {
    errors.push('coordinateSystem must be "WGS84".');
  }

  if (!Array.isArray(worldMap.nodes)) {
    errors.push("nodes must be an array.");
  }
  if (!Array.isArray(worldMap.edges)) {
    errors.push("edges must be an array.");
  }

  if (!Array.isArray(worldMap.nodes) || !Array.isArray(worldMap.edges)) {
    return { valid: false, errors };
  }

  const nodeIds = new Set();
  const cityIds = new Set();

  worldMap.nodes.forEach((node, index) => {
    const path = `nodes[${index}]`;
    if (!isRecord(node)) {
      errors.push(`${path} must be an object.`);
      return;
    }

    if (!isNonEmptyString(node.id)) {
      errors.push(`${path}.id is required.`);
    } else if (nodeIds.has(node.id)) {
      errors.push(`Duplicate node id: ${node.id}.`);
    } else {
      nodeIds.add(node.id);
    }

    if (!isNonEmptyString(node.name)) {
      errors.push(`${path}.name is required.`);
    }

    if (!NODE_TYPES.has(node.type)) {
      errors.push(`${path}.type must be one of: ${[...NODE_TYPES].join(", ")}.`);
    }

    if (!isRecord(node.coordinates)) {
      errors.push(`${path}.coordinates must be an object.`);
    } else {
      const { lat, lon } = node.coordinates;
      if (!isFiniteNumber(lat) || lat < -90 || lat > 90) {
        errors.push(`${path}.coordinates.lat must be between -90 and 90.`);
      }
      if (!isFiniteNumber(lon) || lon < -180 || lon > 180) {
        errors.push(`${path}.coordinates.lon must be between -180 and 180.`);
      }
    }

    if (!EVIDENCE_TYPES.has(node.evidenceType)) {
      errors.push(`${path}.evidenceType is invalid.`);
    }
    if (!CONFIDENCE_LEVELS.has(node.confidence)) {
      errors.push(`${path}.confidence is invalid.`);
    }

    if (node.type === "city") {
      if (!isNonEmptyString(node.cityId)) {
        errors.push(`${path}.cityId is required for city nodes.`);
      } else if (cityIds.has(node.cityId)) {
        errors.push(`Duplicate city id: ${node.cityId}.`);
      } else {
        cityIds.add(node.cityId);
      }
    }

    validateSourceRefs(node.sourceRefs, `${path}.sourceRefs`, errors);
  });

  const edgeIds = new Set();
  worldMap.edges.forEach((edge, index) => {
    const path = `edges[${index}]`;
    if (!isRecord(edge)) {
      errors.push(`${path} must be an object.`);
      return;
    }

    if (!isNonEmptyString(edge.id)) {
      errors.push(`${path}.id is required.`);
    } else if (edgeIds.has(edge.id)) {
      errors.push(`Duplicate edge id: ${edge.id}.`);
    } else {
      edgeIds.add(edge.id);
    }

    if (!isNonEmptyString(edge.from) || !nodeIds.has(edge.from)) {
      errors.push(`${path}.from must reference an existing node.`);
    }
    if (!isNonEmptyString(edge.to) || !nodeIds.has(edge.to)) {
      errors.push(`${path}.to must reference an existing node.`);
    }
    if (edge.from === edge.to) {
      errors.push(`${path} cannot connect a node to itself.`);
    }

    if (!isFiniteNumber(edge.distanceKm) || edge.distanceKm <= 0) {
      errors.push(`${path}.distanceKm must be a positive number.`);
    }

    if (!isNonEmptyString(edge.routeKind)) {
      errors.push(`${path}.routeKind is required.`);
    }
    if (!EVIDENCE_TYPES.has(edge.evidenceType)) {
      errors.push(`${path}.evidenceType is invalid.`);
    }
    if (!CONFIDENCE_LEVELS.has(edge.confidence)) {
      errors.push(`${path}.confidence is invalid.`);
    }
    if (edge.bidirectional !== undefined && typeof edge.bidirectional !== "boolean") {
      errors.push(`${path}.bidirectional must be a boolean when provided.`);
    }

    validateSourceRefs(edge.sourceRefs, `${path}.sourceRefs`, errors);
  });

  return { valid: errors.length === 0, errors };
}

/**
 * Find the minimum-distance route through the supplied graph.
 * Edge distance is route distance, not straight-line distance between cities.
 * Edges are bidirectional unless bidirectional is explicitly false.
 */
export function findRoute(worldMap, originNodeId, destinationNodeId) {
  const validation = validateWorldMap(worldMap);
  if (!validation.valid) {
    return { ok: false, error: "INVALID_WORLD_MAP", details: validation.errors };
  }

  const nodeById = new Map(worldMap.nodes.map((node) => [node.id, node]));
  if (!nodeById.has(originNodeId)) {
    return { ok: false, error: "ORIGIN_NOT_FOUND" };
  }
  if (!nodeById.has(destinationNodeId)) {
    return { ok: false, error: "DESTINATION_NOT_FOUND" };
  }
  if (originNodeId === destinationNodeId) {
    return {
      ok: true,
      nodeIds: [originNodeId],
      edgeIds: [],
      distanceKm: 0
    };
  }

  const adjacency = new Map(worldMap.nodes.map((node) => [node.id, []]));
  for (const edge of worldMap.edges) {
    adjacency.get(edge.from).push({
      nodeId: edge.to,
      edge,
      distanceKm: edge.distanceKm
    });
    if (edge.bidirectional !== false) {
      adjacency.get(edge.to).push({
        nodeId: edge.from,
        edge,
        distanceKm: edge.distanceKm
      });
    }
  }

  const distances = new Map(worldMap.nodes.map((node) => [node.id, Infinity]));
  const previous = new Map();
  const unvisited = new Set(nodeById.keys());
  distances.set(originNodeId, 0);

  while (unvisited.size > 0) {
    let currentId = null;
    let currentDistance = Infinity;

    for (const candidateId of unvisited) {
      const candidateDistance = distances.get(candidateId);
      if (candidateDistance < currentDistance) {
        currentDistance = candidateDistance;
        currentId = candidateId;
      }
    }

    if (currentId === null || currentDistance === Infinity) break;
    if (currentId === destinationNodeId) break;
    unvisited.delete(currentId);

    for (const neighbor of adjacency.get(currentId)) {
      if (!unvisited.has(neighbor.nodeId)) continue;
      const nextDistance = currentDistance + neighbor.distanceKm;
      if (nextDistance < distances.get(neighbor.nodeId)) {
        distances.set(neighbor.nodeId, nextDistance);
        previous.set(neighbor.nodeId, {
          previousNodeId: currentId,
          edgeId: neighbor.edge.id
        });
      }
    }
  }

  const totalDistance = distances.get(destinationNodeId);
  if (!Number.isFinite(totalDistance)) {
    return { ok: false, error: "NO_ROUTE" };
  }

  const nodeIds = [destinationNodeId];
  const edgeIds = [];
  let cursor = destinationNodeId;

  while (cursor !== originNodeId) {
    const step = previous.get(cursor);
    if (!step) {
      return { ok: false, error: "ROUTE_RECONSTRUCTION_FAILED" };
    }
    edgeIds.unshift(step.edgeId);
    nodeIds.unshift(step.previousNodeId);
    cursor = step.previousNodeId;
  }

  return {
    ok: true,
    nodeIds,
    edgeIds,
    distanceKm: totalDistance
  };
}
