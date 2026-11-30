function getGoogleMapsApiKey() {
  return (
    process.env.GOOGLE_MAPS_API_KEY ||
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    ""
  );
}

function readRouteDurationSeconds(duration) {
  if (!duration || typeof duration !== "string") {
    return 0;
  }

  return Number(duration.replace("s", "")) || 0;
}

function formatDuration(seconds) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;

  if (hours > 0 && remainingMinutes > 0) {
    return `${hours} hr ${remainingMinutes} min`;
  }

  if (hours > 0) {
    return `${hours} hr`;
  }

  return `${minutes} min`;
}

function formatDistance(meters) {
  const miles = Number(meters || 0) / 1609.344;

  if (miles >= 10) {
    return `${Math.round(miles)} mi`;
  }

  return `${miles.toFixed(1)} mi`;
}

function readWaypointAddresses(value) {
  const waypointValue = Array.isArray(value) ? value.join("|") : value;

  return String(waypointValue || "")
    .split("|")
    .map((address) => address.trim())
    .filter(Boolean)
    .slice(0, 10);
}

function readDepartureTime(value) {
  const departureTime = new Date(String(value || ""));

  if (
    Number.isNaN(departureTime.getTime()) ||
    departureTime.getTime() < Date.now() - 60_000
  ) {
    return "";
  }

  return departureTime.toISOString();
}

function readLatLng(latitudeValue, longitudeValue) {
  const latitude = Number(latitudeValue);
  const longitude = Number(longitudeValue);

  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  ) {
    return null;
  }

  return { latitude, longitude };
}

export default async function handler(request, response) {
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    response.status(405).json({ error: "Method not allowed" });
    return;
  }

  const apiKey = getGoogleMapsApiKey();
  const origin = String(request.query.origin || "").trim();
  const destination = String(request.query.destination || "").trim();
  const originLatLng = readLatLng(
    request.query.originLatitude,
    request.query.originLongitude,
  );
  const waypointAddresses = readWaypointAddresses(request.query.waypoints);
  const departureTime = readDepartureTime(request.query.departureTime);
  const shouldOptimizeWaypoints =
    String(request.query.optimizeWaypoints || "") === "true";
  if (!apiKey) {
    response.status(500).json({ error: "Missing Google Maps API key." });
    return;
  }

  if ((!origin && !originLatLng) || !destination) {
    response.status(400).json({ error: "Origin and destination are required." });
    return;
  }

  try {
    const routeResponse = await fetch(
      "https://routes.googleapis.com/directions/v2:computeRoutes",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": apiKey,
          "X-Goog-FieldMask":
            "routes.duration,routes.staticDuration,routes.distanceMeters,routes.polyline.encodedPolyline,routes.optimizedIntermediateWaypointIndex,routes.legs.duration,routes.legs.staticDuration,routes.legs.distanceMeters",
        },
        body: JSON.stringify({
          origin: originLatLng
            ? { location: { latLng: originLatLng } }
            : { address: origin },
          destination: { address: destination },
          ...(waypointAddresses.length > 0
            ? {
                intermediates: waypointAddresses.map((address) => ({
                  address,
                })),
                optimizeWaypointOrder: shouldOptimizeWaypoints,
              }
            : {}),
          travelMode: "DRIVE",
          routingPreference: "TRAFFIC_AWARE",
          ...(departureTime ? { departureTime } : {}),
          computeAlternativeRoutes: false,
          units: "IMPERIAL",
        }),
      },
    );

    const routeData = await routeResponse.json();

    if (!routeResponse.ok) {
      response.status(routeResponse.status).json({
        error:
          routeData?.error?.message ||
          "Google Maps could not calculate this route.",
      });
      return;
    }

    const route = Array.isArray(routeData.routes) ? routeData.routes[0] : null;

    if (!route) {
      response.status(404).json({ error: "No route found." });
      return;
    }

    const durationSeconds =
      readRouteDurationSeconds(route.duration) ||
      readRouteDurationSeconds(route.staticDuration);

    response.status(200).json({
      durationSeconds,
      durationText: formatDuration(durationSeconds),
      distanceMeters: route.distanceMeters || 0,
      distanceText: formatDistance(route.distanceMeters),
      legs: Array.isArray(route.legs)
        ? route.legs.map((leg) => {
            const legDurationSeconds =
              readRouteDurationSeconds(leg.duration) ||
              readRouteDurationSeconds(leg.staticDuration);

            return {
              durationSeconds: legDurationSeconds,
              durationText: formatDuration(legDurationSeconds),
              distanceMeters: leg.distanceMeters || 0,
              distanceText: formatDistance(leg.distanceMeters),
            };
          })
        : [],
      encodedPolyline: route.polyline?.encodedPolyline || "",
      optimizedWaypointOrder: Array.isArray(
        route.optimizedIntermediateWaypointIndex,
      )
        ? route.optimizedIntermediateWaypointIndex
        : [],
    });
  } catch (error) {
    console.error("Unable to calculate Google route:", error);
    response.status(500).json({ error: "Unable to calculate route." });
  }
}
