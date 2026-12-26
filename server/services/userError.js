// An error whose message the user may read, such as "Already booked"
export class UserError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
