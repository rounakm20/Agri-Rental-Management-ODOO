// The address of table alias t (farmers or bookings) as one JSON value
export const addressOf = (t) =>
  `json_build_object('address_line', ${t}.address_line, 'tehsil', ${t}.tehsil, 'district', ${t}.district, 'pincode', ${t}.pincode)`;
