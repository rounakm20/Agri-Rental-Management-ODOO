// Also someone who still has the starting PIN. Only for seeing who is logged in and changing the PIN.
export const loggedIn = (req, res, next) => (req.user ? next() : res.status(401).json({ error: 'Please log in' }));

// allow() = any logged-in user, allow('owner') = only the owner
export const allow = (...roles) => (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Please log in' });
  if (req.user.must_change_pin) return res.status(403).json({ error: 'Please choose your own PIN first' });
  if (roles.length > 0 && !roles.includes(req.user.role)) {
    return res.status(403).json({ error: 'Not allowed' });
  }
  next();
};
