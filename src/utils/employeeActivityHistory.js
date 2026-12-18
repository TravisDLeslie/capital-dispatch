function normalizeIdentity(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function getIdentity(user, employeeName) {
  return {
    ids: new Set(
      [user?.id, user?.uid].map((value) => String(value || "").trim()).filter(Boolean),
    ),
    emails: new Set(
      [user?.email]
        .map((value) => String(value || "").trim().toLowerCase())
        .filter(Boolean),
    ),
    names: new Set(
      [employeeName, user?.displayName, user?.driverName]
        .map(normalizeIdentity)
        .filter(Boolean),
    ),
  };
}

function actorMatches(record, identity, prefix) {
  const actor = record?.[prefix];
  const actorId = String(
    record?.[`${prefix}Id`] || actor?.id || actor?.uid || "",
  ).trim();
  const actorEmail = String(
    record?.[`${prefix}Email`] || actor?.email || "",
  )
    .trim()
    .toLowerCase();
  const actorName = normalizeIdentity(
    record?.[`${prefix}Name`] || actor?.name || actor?.displayName || "",
  );

  return Boolean(
    (actorId && identity.ids.has(actorId)) ||
      (actorEmail && identity.emails.has(actorEmail)) ||
      (actorName && identity.names.has(actorName)),
  );
}

function namedActorMatches(value, identity) {
  const actorName = normalizeIdentity(value);
  return Boolean(actorName && identity.names.has(actorName));
}

function orderOwnerMatches(record, identity) {
  const orderedBy = String(record?.orderedBy || "").trim();

  return orderedBy
    ? namedActorMatches(orderedBy, identity)
    : actorMatches(record, identity, "createdBy");
}

function assignedDriverMatches(record, identity) {
  const candidateNames = [record?.driver];

  if (Array.isArray(record?.drivers)) {
    candidateNames.push(...record.drivers);
  }

  if (Array.isArray(record?.dispatchAssignments)) {
    record.dispatchAssignments.forEach((assignment) => {
      candidateNames.push(assignment?.driver);
    });
  }

  return candidateNames.some((candidateName) =>
    namedActorMatches(candidateName, identity),
  );
}

function getValidTimestamp(...values) {
  return values.find((value) => {
    if (!value) return false;
    const date = new Date(value);
    return !Number.isNaN(date.getTime());
  });
}

function getDetail(...values) {
  return values
    .map((value) => String(value || "").trim())
    .filter(Boolean)
    .join(" · ");
}

function getRecordNumber(label, value) {
  const cleanValue = String(value || "").trim();
  return cleanValue ? `${label} ${cleanValue}` : label;
}

export function buildEmployeeHistoricalActivity({
  employeeName,
  user,
  sources = {},
}) {
  const identity = getIdentity(user, employeeName);
  const events = [];
  const seenKeys = new Set();

  function addEvent(event, dedupeKey = event.id) {
    if (!event.occurredAt || seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);
    events.push({ type: "business_action", ...event });
  }

  (sources.salesOrders || []).forEach((order) => {
    if (!orderOwnerMatches(order, identity)) return;
    const occurredAt = getValidTimestamp(order.createdAt, order.updatedAt);
    const orderKey = normalizeIdentity(order.orderNumber || order.id);

    addEvent(
      {
        id: `sales-order-${order.id}`,
        occurredAt,
        title: `Created ${getRecordNumber("order", order.orderNumber)}`,
        detail: getDetail(order.customerName || order.businessName, order.jobNumber),
        areaLabel: "Sales Orders",
      },
      `order-${orderKey}`,
    );
  });

  (sources.orderBuilds || []).forEach((order) => {
    if (orderOwnerMatches(order, identity)) {
      const occurredAt = getValidTimestamp(order.createdAt, order.updatedAt);
      const orderKey = normalizeIdentity(order.orderNumber || order.id);

      addEvent(
        {
          id: `order-build-${order.id}`,
          occurredAt,
          title: `Created ${getRecordNumber("order", order.orderNumber)}`,
          detail: getDetail(order.customerName || order.businessName, order.jobNumber),
          areaLabel: "Open Orders",
        },
        `order-${orderKey}`,
      );
    }

    if (actorMatches(order, identity, "completedBy")) {
      addEvent({
        id: `order-build-completed-${order.id}`,
        occurredAt: getValidTimestamp(order.completedAt),
        title: `Completed ${getRecordNumber("order", order.orderNumber)}`,
        detail: getDetail(order.customerName || order.businessName, order.jobNumber),
        areaLabel: "Open Orders",
      });
    }
  });

  (sources.checkIns || []).forEach((checkIn) => {
    if (
      !namedActorMatches(checkIn.checkedInBy, identity) &&
      !actorMatches(checkIn, identity, "checkedInBy")
    ) {
      return;
    }

    addEvent({
      id: `check-in-${checkIn.id}`,
      occurredAt: getValidTimestamp(checkIn.checkedInAt, checkIn.createdAt),
      title: `Checked in ${getRecordNumber("PO", checkIn.poNumber)}`,
      detail: getDetail(checkIn.vendor, checkIn.receivingTruckLabel),
      areaLabel: "Receiving",
    });
  });

  (sources.yardTasks || []).forEach((task) => {
    if (actorMatches(task, identity, "createdBy")) {
      addEvent({
        id: `yard-task-created-${task.id}`,
        occurredAt: getValidTimestamp(task.createdAt),
        title: `Created yard task: ${task.title || "Untitled task"}`,
        detail: getDetail(task.area, task.assignedTo ? `Assigned to ${task.assignedTo}` : ""),
        areaLabel: "Yard Tasks",
      });
    }

    if (actorMatches(task, identity, "completedBy")) {
      addEvent({
        id: `yard-task-completed-${task.id}`,
        occurredAt: getValidTimestamp(task.completedAt),
        title: `Completed yard task: ${task.title || "Untitled task"}`,
        detail: getDetail(task.area),
        areaLabel: "Yard Tasks",
      });
    }
  });

  (sources.supplierRuns || []).forEach((run) => {
    if (!run.sourceOrderId && orderOwnerMatches(run, identity)) {
      addEvent({
        id: `supplier-run-${run.id}`,
        occurredAt: getValidTimestamp(run.createdAt, run.updatedAt),
        title: `Created South pickup ${getRecordNumber("PO", run.poNumber)}`,
        detail: getDetail(run.vendor, run.customerName),
        areaLabel: "South Pickups",
      });
    }

    if (
      assignedDriverMatches(run, identity) &&
      (run.status === "complete" || run.completedAt || run.stopCompletedAt)
    ) {
      addEvent({
        id: `supplier-run-completed-${run.id}`,
        occurredAt: getValidTimestamp(
          run.stopCompletedAt,
          run.completedAt,
          run.updatedAt,
        ),
        title: `Completed South pickup ${getRecordNumber("PO", run.poNumber)}`,
        detail: getDetail(run.vendor, run.customerName),
        areaLabel: "South Pickups",
      });
    }
  });

  (sources.theirTruckPOs || []).forEach((po) => {
    if (po.sourceOrderId || !orderOwnerMatches(po, identity)) return;

    addEvent({
      id: `their-truck-po-${po.id}`,
      occurredAt: getValidTimestamp(po.createdAt, po.updatedAt),
      title: `Created supplier delivery ${getRecordNumber("PO", po.poNumber)}`,
      detail: getDetail(po.vendor, po.customerName),
      areaLabel: "Their Truck",
    });
  });

  (sources.podPickups || []).forEach((pickup) => {
    if (!pickup.sourceOrderId && orderOwnerMatches(pickup, identity)) {
      addEvent({
        id: `pod-pickup-${pickup.id}`,
        occurredAt: getValidTimestamp(pickup.createdAt, pickup.updatedAt),
        title: `Created POD pickup ${getRecordNumber("PO", pickup.poNumber)}`,
        detail: getDetail(pickup.vendor, pickup.customerName),
        areaLabel: "POD Pickups",
      });
    }

    if (actorMatches(pickup, identity, "completedBy")) {
      addEvent({
        id: `pod-pickup-completed-${pickup.id}`,
        occurredAt: getValidTimestamp(pickup.completedAt),
        title: `Completed POD pickup ${getRecordNumber("PO", pickup.poNumber)}`,
        detail: getDetail(pickup.vendor, pickup.customerName),
        areaLabel: "POD Pickups",
      });
    }
  });

  (sources.deliveries || []).forEach((delivery) => {
    if (actorMatches(delivery, identity, "createdBy")) {
      addEvent({
        id: `delivery-${delivery.id}`,
        occurredAt: getValidTimestamp(delivery.createdAt, delivery.updatedAt),
        title: `Created delivery for ${getRecordNumber("order", delivery.orderNumber)}`,
        detail: getDetail(delivery.customerName, delivery.deliveryDate),
        areaLabel: "Deliveries",
      });
    }

    if (
      assignedDriverMatches(delivery, identity) &&
      (delivery.status === "complete" ||
        delivery.delivered === true ||
        delivery.deliveredAt ||
        delivery.completedAt)
    ) {
      addEvent({
        id: `delivery-completed-${delivery.id}`,
        occurredAt: getValidTimestamp(
          delivery.deliveredAt,
          delivery.completedAt,
          delivery.updatedAt,
        ),
        title: `Delivered ${getRecordNumber("order", delivery.orderNumber)}`,
        detail: getDetail(
          delivery.customerName,
          delivery.deliveryAddress || delivery.jobAddress || delivery.address,
        ),
        areaLabel: "Deliveries",
      });
    }
  });

  return events.sort(
    (firstEvent, secondEvent) =>
      new Date(secondEvent.occurredAt).getTime() -
      new Date(firstEvent.occurredAt).getTime(),
  );
}
