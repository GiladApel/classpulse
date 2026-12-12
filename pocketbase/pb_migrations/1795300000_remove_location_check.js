/// <reference path="../pb_data/types.d.ts" />

// The location check was removed (ADR-015): lessons no longer store a centre, radius or mode, and check-ins no
// longer store a distance or a location flag.
const SESSION_FIELDS = ["geo_lat", "geo_lng", "geo_radius_m", "geofence_mode"];
const RECORD_FIELDS = ["distance_m", "geo_flag"];

migrate(
  (app) => {
    const sessions = app.findCollectionByNameOrId("sessions");
    for (const name of SESSION_FIELDS) sessions.fields.removeByName(name);
    app.save(sessions);

    const records = app.findCollectionByNameOrId("attendance_records");
    for (const name of RECORD_FIELDS) records.fields.removeByName(name);
    app.save(records);
  },
  (app) => {
    const sessions = app.findCollectionByNameOrId("sessions");
    sessions.fields.add(new NumberField({ name: "geo_lat" }));
    sessions.fields.add(new NumberField({ name: "geo_lng" }));
    sessions.fields.add(new NumberField({ name: "geo_radius_m", min: 10, max: 2000 }));
    sessions.fields.add(new SelectField({ name: "geofence_mode", values: ["lenient", "strict"], maxSelect: 1 }));
    app.save(sessions);

    const records = app.findCollectionByNameOrId("attendance_records");
    records.fields.add(new NumberField({ name: "distance_m" }));
    records.fields.add(new BoolField({ name: "geo_flag" }));
    app.save(records);
  },
);
