package server

import (
	"cmp"
	"strings"
)

// compareNatural orders names the way a reader counts them: a run of digits is
// compared as a number, so 第2話 comes before 第10話. Full-width digits count as
// digits, and a number comes before any other character. Names that differ only in how a number is written, such as 1 and 01,
// fall back to plain string order, which keeps the order total.
func compareNatural(a, b string) int {
	left, right := []rune(a), []rune(b)

	for len(left) > 0 && len(right) > 0 {
		leftNumber, leftRest := cutNumber(left)
		rightNumber, rightRest := cutNumber(right)

		// The rest is shorter only when the name starts with a digit.
		leftIsNumber, rightIsNumber := len(leftRest) < len(left), len(rightRest) < len(right)
		if leftIsNumber != rightIsNumber {
			// Comparing characters here would put full-width digits after 第 but
			// half-width ones before it, although both are the same number.
			if leftIsNumber {
				return -1
			}

			return 1
		}
		if leftIsNumber {
			// Without leading zeros, the longer number is the larger one.
			if c := cmp.Compare(len(leftNumber), len(rightNumber)); c != 0 {
				return c
			}
			if c := strings.Compare(leftNumber, rightNumber); c != 0 {
				return c
			}
			left, right = leftRest, rightRest

			continue
		}

		if c := cmp.Compare(left[0], right[0]); c != 0 {
			return c
		}
		left, right = left[1:], right[1:]
	}

	if c := cmp.Compare(len(left), len(right)); c != 0 {
		return c
	}

	return strings.Compare(a, b)
}

// cutNumber splits the leading digits off name. The number is returned in ASCII
// without leading zeros, as a string so that its length is not limited.
func cutNumber(name []rune) (string, []rune) {
	var number strings.Builder

	for i, r := range name {
		if r >= '０' && r <= '９' {
			r += '0' - '０'
		}
		if r < '0' || r > '9' {
			return number.String(), name[i:]
		}
		if r != '0' || number.Len() > 0 {
			number.WriteRune(r)
		}
	}

	return number.String(), nil
}
