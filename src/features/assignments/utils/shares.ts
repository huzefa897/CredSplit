// The most shares one transaction can be split into. Only the backend works out amounts
// (`backend/assignments/split.py`); this is here so the split screen can stop a person before they
// ask for more than it will accept.
export const MAX_TOTAL_SHARES = 100
