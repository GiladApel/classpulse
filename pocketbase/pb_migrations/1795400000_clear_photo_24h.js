/// <reference path="../pb_data/types.d.ts" />

// Students now see the class photo unblurred (ADR-016), so there is no blurred copy; instead every class photo of a
// lesson is deleted a day after it ends, and `photos_purged` marks the lessons already cleaned up.
migrate(
  (app) => {
    const headcounts = app.findCollectionByNameOrId("headcounts");
    headcounts.fields.removeByName("blurred_photo");
    app.save(headcounts);

    const sessions = app.findCollectionByNameOrId("sessions");
    sessions.fields.add(new BoolField({ name: "photos_purged" }));
    app.save(sessions);
  },
  (app) => {
    const sessions = app.findCollectionByNameOrId("sessions");
    sessions.fields.removeByName("photos_purged");
    app.save(sessions);

    const headcounts = app.findCollectionByNameOrId("headcounts");
    headcounts.fields.add(new FileField({ name: "blurred_photo", maxSelect: 1, maxSize: 5242880, mimeTypes: ["image/jpeg"], protected: true }));
    app.save(headcounts);
  },
);
