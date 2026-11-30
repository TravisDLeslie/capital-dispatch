import { ArrowRight, Clock3, MapPin, Navigation, Truck } from "lucide-react";
import { useEffect, useState } from "react";
import useTruckYardActivity from "../hooks/useTruckYardActivity";
import TruckDeliveryEvent from "./TruckDeliveryEvent";
import {
  CAPITAL_LUMBER_YARD,
  formatYardDepartureTime,
  getDeliveryActivityDetails,
  getTruckOperationalLabel,
} from "../utils/truckYardActivity";

const TRUCK_STATE_STYLES = {
  idle: {
    badge: "bg-amber-100 text-amber-800",
    card: "border-amber-200 bg-amber-50/70 hover:border-amber-300",
    icon: "bg-amber-500",
    label: "text-amber-800",
  },
  moving: {
    badge: "bg-emerald-100 text-emerald-800",
    card: "border-emerald-200 bg-emerald-50/70 hover:border-emerald-300",
    icon: "bg-emerald-600",
    label: "text-emerald-800",
  },
  parked: {
    badge: "bg-red-100 text-red-800",
    card: "border-red-200 bg-red-50/60 hover:border-red-300",
    icon: "bg-red-600",
    label: "text-red-800",
  },
  unknown: {
    badge: "bg-slate-100 text-slate-700",
    card: "border-slate-200 bg-slate-50/70 hover:border-slate-300",
    icon: "bg-slate-700",
    label: "text-slate-600",
  },
};

function getEtaSignature(activity, destination) {
  const latitude = Number(activity?.coordinates?.latitude);
  const longitude = Number(activity?.coordinates?.longitude);

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || !destination) {
    return "";
  }

  return [
    latitude.toFixed(5),
    longitude.toFixed(5),
    destination.toLowerCase(),
  ].join("|");
}

function useDeliveryRouteEtas(activities) {
  const [routeEtas, setRouteEtas] = useState({});

  useEffect(() => {
    const routableActivities = activities
      .map((activity) => {
        const deliveryDetails = getDeliveryActivityDetails(
          activity.assignedDelivery,
        );
        const signature = getEtaSignature(activity, deliveryDetails?.address);

        return { activity, deliveryDetails, signature };
      })
      .filter(
        ({ activity, signature }) => activity.atYard === false && signature,
      );

    if (routableActivities.length === 0) {
      setRouteEtas({});
      return undefined;
    }

    const abortController = new AbortController();
    const activeIds = new Set(
      routableActivities.map(({ activity }) => activity.id),
    );

    setRouteEtas((currentEtas) => {
      const nextEtas = Object.fromEntries(
        Object.entries(currentEtas).filter(([activityId]) =>
          activeIds.has(activityId),
        ),
      );

      routableActivities.forEach(({ activity, signature }) => {
        const currentEta = currentEtas[activity.id];

        nextEtas[activity.id] =
          currentEta?.signature === signature
            ? { ...currentEta, isRefreshing: true }
            : { isLoading: true, signature };
      });

      return nextEtas;
    });

    routableActivities.forEach(
      async ({ activity, deliveryDetails, signature }) => {
        const originLatitude = String(activity.coordinates.latitude);
        const originLongitude = String(activity.coordinates.longitude);
        const origin =
          String(activity.locationAddress || "").trim() ||
          `${originLatitude},${originLongitude}`;
        const searchParams = new URLSearchParams({
          destination: deliveryDetails.address,
          // The reported address keeps this compatible with the currently
          // deployed route endpoint. Explicit coordinates let newer endpoint
          // versions route from the truck's exact live position.
          origin,
          originLatitude,
          originLongitude,
        });

        try {
          const response = await fetch(`/api/maps/route?${searchParams}`, {
            signal: abortController.signal,
          });
          const routeData = await response.json().catch(() => ({}));

          if (!response.ok) {
            throw new Error(
              routeData?.error || "Unable to calculate the delivery ETA.",
            );
          }

          if (!abortController.signal.aborted) {
            setRouteEtas((currentEtas) => ({
              ...currentEtas,
              [activity.id]: {
                distanceText: String(routeData.distanceText || "").trim(),
                durationText: String(routeData.durationText || "").trim(),
                isLoading: false,
                isRefreshing: false,
                signature,
              },
            }));
          }
        } catch (routeError) {
          if (routeError.name === "AbortError") return;

          console.error("Unable to calculate a truck delivery ETA:", routeError);
          setRouteEtas((currentEtas) => ({
            ...currentEtas,
            [activity.id]: {
              error: routeError.message || "ETA unavailable",
              isLoading: false,
              isRefreshing: false,
              signature,
            },
          }));
        }
      },
    );

    return () => abortController.abort();
  }, [activities]);

  return routeEtas;
}

export default function MainDashboardTruckActivity({
  deliveries = [],
  onPageChange,
}) {
  const {
    activities,
    error,
    idleCount,
    isLoading,
    movingCount,
    parkedCount,
  } = useTruckYardActivity({ deliveries });
  const routeEtas = useDeliveryRouteEtas(activities);

  return (
    <section className="mb-5 overflow-hidden rounded-[2rem] border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50/80 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-950 text-white shadow-sm">
            <Navigation className="h-5 w-5" aria-hidden="true" strokeWidth={2.7} />
          </span>
          <div>
            <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[#FC2C38]">
              Live yard activity
            </p>
            <h2 className="text-xl font-black tracking-tight text-slate-950">
              Truck departures
            </h2>
            <p className="mt-0.5 text-xs font-semibold text-slate-500">
              {CAPITAL_LUMBER_YARD.address}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.08em] text-emerald-800">
            {movingCount} moving
          </span>
          <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.08em] text-amber-800">
            {idleCount} idle
          </span>
          <span className="rounded-full bg-red-100 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.08em] text-red-800">
            {parkedCount} parked
          </span>
          <button
            type="button"
            onClick={() => onPageChange?.("dispatch-trucks")}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-black text-slate-700 transition hover:border-blue-200 hover:text-blue-700"
          >
            View trucks
            <ArrowRight className="h-4 w-4" aria-hidden="true" strokeWidth={2.7} />
          </button>
        </div>
      </div>

      {error && activities.length === 0 ? (
        <div className="px-5 py-5 text-sm font-bold text-slate-500">
          Truck activity is temporarily unavailable. Open the Truck Map to refresh the Bouncie connection.
        </div>
      ) : isLoading && activities.length === 0 ? (
        <div className="grid gap-2 p-3 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((placeholder) => (
            <div
              key={placeholder}
              className="h-28 animate-pulse rounded-2xl bg-slate-100"
            />
          ))}
        </div>
      ) : activities.length > 0 ? (
        <div className="grid gap-2 p-3 sm:grid-cols-2 xl:grid-cols-4">
          {activities.map((activity) => {
            const deliveryDetails = getDeliveryActivityDetails(
              activity.assignedDelivery,
            );
            const routeEta = routeEtas[activity.id];
            const departureTime = formatYardDepartureTime(activity.departedAt);
            const atYard = activity.atYard === true;
            const stateStyles =
              TRUCK_STATE_STYLES[activity.operationalState] ||
              TRUCK_STATE_STYLES.unknown;
            const quickScanImage =
              activity.photoDataUrl || activity.mapBadgeIconUrl;
            const isTruckPhoto = Boolean(activity.photoDataUrl);

            return (
              <button
                key={activity.id}
                type="button"
                onClick={() => onPageChange?.("dispatch-trucks")}
                className={`min-w-0 rounded-2xl border p-3 text-left transition hover:-translate-y-0.5 hover:shadow-md ${stateStyles.card}`}
              >
                <span className="flex items-start gap-3">
                  <span className={`flex h-14 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border-2 border-white text-white shadow-sm ${stateStyles.icon}`}>
                    {quickScanImage ? (
                      <img
                        src={quickScanImage}
                        alt={`${activity.title} truck`}
                          className={`h-full w-full ${
                            isTruckPhoto
                              ? "scale-110 object-cover"
                              : "scale-125 bg-white object-contain"
                          }`}
                      />
                    ) : (
                      <Truck className="h-7 w-7" aria-hidden="true" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-black text-slate-950">
                        {activity.title}
                      </span>
                      <span className={`shrink-0 text-[9px] font-black uppercase tracking-[0.08em] ${stateStyles.label}`}>
                        {getTruckOperationalLabel(activity.operationalState)}
                      </span>
                    </span>
                    {departureTime ? (
                      <span className="mt-1 flex items-center gap-1 text-[10px] font-black uppercase tracking-[0.06em] text-slate-500">
                        <Clock3 className="h-3 w-3" aria-hidden="true" />
                        Left {departureTime}
                      </span>
                    ) : null}
                  </span>
                </span>

                <span className="mt-3 block text-xs font-bold leading-5 text-slate-700">
                  {deliveryDetails && !atYard ? (
                    <>
                      Delivering {deliveryDetails.orderNumber ? `#${deliveryDetails.orderNumber}` : "order"} for {deliveryDetails.customer}
                    </>
                  ) : atYard ? (
                    "Currently at Capital Lumber"
                  ) : (
                    "Away from Capital Lumber"
                  )}
                </span>
                {deliveryDetails && !atYard ? (
                  <span className="mt-1.5 flex items-center gap-1 text-[10px] font-black uppercase tracking-[0.06em] text-blue-700">
                    <Navigation className="h-3 w-3 shrink-0" aria-hidden="true" />
                    {routeEta?.durationText ? (
                      <>
                        {routeEta.durationText} away
                        {routeEta.distanceText
                          ? ` · ${routeEta.distanceText}`
                          : ""}
                      </>
                    ) : routeEta?.error ? (
                      "ETA unavailable"
                    ) : (
                      "Calculating ETA…"
                    )}
                  </span>
                ) : null}
                {deliveryDetails?.address && !atYard ? (
                  <span className="mt-1 flex items-start gap-1 text-[10px] font-semibold leading-4 text-slate-500">
                    <MapPin className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                    <span className="line-clamp-2">{deliveryDetails.address}</span>
                  </span>
                ) : null}
                <TruckDeliveryEvent
                  atYard={atYard}
                  compact
                  departedAt={activity.departedAt}
                  delivery={activity.latestCompletedDelivery}
                  returnedAt={activity.returnedAt}
                  showAddress
                />
              </button>
            );
          })}
        </div>
      ) : (
        <div className="px-5 py-5 text-sm font-bold text-slate-500">
          No connected trucks are reporting yet.
        </div>
      )}
    </section>
  );
}
