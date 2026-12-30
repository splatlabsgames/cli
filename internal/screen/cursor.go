package screen

// cursorAnswer finds a terminal's answer to where its cursor is, in what
// came from it: ESC [ row ; column R. from and to are where the answer is,
// as the player may have typed around it.
func cursorAnswer(came []byte) (row, column, from, to int, found bool) {
	for from = 0; from+1 < len(came); from++ {
		if came[from] != 0x1b || came[from+1] != '[' {
			continue
		}
		at := from + 2
		row, at = number(came, at)
		if row == 0 || at >= len(came) || came[at] != ';' {
			continue
		}
		column, at = number(came, at+1)
		if column == 0 || at >= len(came) || came[at] != 'R' {
			continue
		}
		return row, column, from, at + 1, true
	}
	return 0, 0, 0, 0, false
}

// number reads the digits at a place, and gives where they end. 0 when
// there are none.
func number(came []byte, at int) (value, end int) {
	for end = at; end < len(came) && came[end] >= '0' && came[end] <= '9' && end-at < 6; end++ {
		value = value*10 + int(came[end]-'0')
	}
	return value, end
}
