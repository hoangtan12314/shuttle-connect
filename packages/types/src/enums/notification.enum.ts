export enum NotificationType {
  REQUEST_CREATED = "REQUEST_CREATED",
  REQUEST_APPROVED = "REQUEST_APPROVED",
  REQUEST_REJECTED = "REQUEST_REJECTED",
  REQUEST_WITHDRAWN = "REQUEST_WITHDRAWN",
  // The host moved a session you asked to join (or are approved for) to a new time or court.
  SESSION_RESCHEDULED = "SESSION_RESCHEDULED",
}
