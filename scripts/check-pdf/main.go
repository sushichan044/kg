// Command check-pdf reports what keeps files from being PDF/X-1a, as pdf0 sees it.
//
// It lives in its own module so that kg itself does not depend on the validator.
package main

import (
	"fmt"
	"os"

	"github.com/mgilbir/pdf0"
	"github.com/mgilbir/pdf0/pdfx"
)

func main() {
	failed := false
	for _, path := range os.Args[1:] {
		violations, err := check(path)
		if err != nil {
			fmt.Printf("%s: %v\n", path, err)
			failed = true
		}
		// Findings about the checker itself count too: they mean that a rule was not checked.
		for _, violation := range violations {
			fmt.Printf("%s: %v\n", path, violation)
			failed = true
		}
	}
	if failed {
		os.Exit(1)
	}
}

func check(path string) ([]pdfx.Violation, error) {
	file, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer file.Close()

	info, err := file.Stat()
	if err != nil {
		return nil, err
	}
	document, err := pdf0.Read(file, info.Size())
	if err != nil {
		return nil, fmt.Errorf("read: %w", err)
	}
	return pdf0.ValidatePDFX(document, pdfx.PDFX1a), nil
}
