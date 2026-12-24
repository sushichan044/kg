# Reports what keeps files from being PDF/X-1a, as the preflight gem sees it.
require "bigdecimal"
# preflight 0.3.0 predates the removal of BigDecimal.new in Ruby 2.7.
def BigDecimal.new(*arguments) = BigDecimal(*arguments)

gem "pdf-reader", "2.17.0"
gem "preflight", "0.3.0"
require "preflight"

issues = ARGV.flat_map do |path|
  Preflight::Profiles::PDFX1A.new.check(path).map { |issue| "#{path}: #{issue.description}" }
end
puts issues
exit issues.empty?
