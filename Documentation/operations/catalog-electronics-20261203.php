<?php

/**
 * Reviewed, additive production catalog operation; default mode is read-only.
 * Run from the verified Laravel release with MILI_CATALOG_MODE=plan|apply|verify.
 * Apply requires the explicit approval phrase and a fresh verified server backup.
 * Never put this file in a public web directory or run it through a web route.
 */
declare(strict_types=1);

use App\Http\Requests\Admin\CategoryAddRequest;
use App\Models\Attribute;
use App\Repositories\CategoryRepository;
use App\Repositories\TranslationRepository;
use App\Services\Item\CategoryService;
use App\Support\Cache\ApiCache;
use App\Support\Storage\FileStorage;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;

function catalogAssert(bool $condition, string $message): void
{
    if (!$condition) {
        throw new RuntimeException($message);
    }
}

function catalogRows(string $table, ?array $ids = null): array
{
    return DB::table($table)->when($ids !== null, fn ($q) => $q->whereIn('id', $ids))
        ->orderBy('id')->get()->map(fn ($row) => (array) $row)->all();
}

function catalogDigest(array $rows): string
{
    return hash('sha256', json_encode($rows, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE));
}

function catalogLabels(string $ka, string $en, string $ru): array
{
    return ['default' => $ka, 'ka' => $ka, 'en' => $en, 'ru' => $ru];
}

$mode = getenv('MILI_CATALOG_MODE') ?: 'plan';
$committed = false;
$uploadedFiles = [];
$lockHeld = false;

try {
    catalogAssert(in_array($mode, ['plan', 'apply', 'verify'], true), 'Invalid operation mode.');
    catalogAssert(realpath('.') === '/var/www/mili-release-d9b7a23', 'Unexpected live release.');
    require 'vendor/autoload.php';
    $app = require 'bootstrap/app.php';
    $app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
    $app->setLocale('ka');
    Config::set('module.current_module_id', 5);
    Config::set('module.current_module_type', 'ecommerce');

    $plans = [
        ['accessories', null, catalogLabels('კომპიუტერის აქსესუარები', 'Computer accessories', 'Компьютерные аксессуары')],
        ['components', null, catalogLabels('კომპიუტერის კომპონენტები', 'Computer components', 'Комплектующие для компьютеров')],
        ['keyboards', 'accessories', catalogLabels('კლავიატურები', 'Keyboards', 'Клавиатуры')],
        ['mice', 'accessories', catalogLabels('მაუსები', 'Computer mice', 'Компьютерные мыши')],
        ['hubs', 'accessories', catalogLabels('USB ჰაბები', 'USB hubs', 'USB-хабы')],
        ['webcams', 'accessories', catalogLabels('ვებკამერები', 'Webcams', 'Веб-камеры')],
        ['ram', 'components', catalogLabels('ოპერატიული მეხსიერება (RAM)', 'Memory (RAM)', 'Оперативная память (RAM)')],
        ['ssd', 'components', catalogLabels('SSD დისკები', 'SSD drives', 'SSD-накопители')],
        ['hdd', 'components', catalogLabels('HDD დისკები', 'HDD drives', 'Жёсткие диски (HDD)')],
        ['gpu', 'components', catalogLabels('ვიდეოკარტები', 'Graphics cards', 'Видеокарты')],
        ['psu', 'components', catalogLabels('კვების ბლოკები', 'Power supply units', 'Блоки питания')],
        ['monitors', 'computers', catalogLabels('მონიტორები', 'Monitors', 'Мониторы')],
        ['fridges', 'appliances', catalogLabels('მაცივრები', 'Refrigerators', 'Холодильники')],
        ['washing', 'appliances', catalogLabels('სარეცხი მანქანები', 'Washing machines', 'Стиральные машины')],
        ['dishwashers', 'appliances', catalogLabels('ჭურჭლის სარეცხი მანქანები', 'Dishwashers', 'Посудомоечные машины')],
    ];
    $attributePlans = [
        catalogLabels('შიდა მეხსიერება', 'Storage capacity', 'Объём накопителя'),
        catalogLabels('ოპერატიული მეხსიერება (RAM)', 'Memory (RAM)', 'Оперативная память (RAM)'),
    ];

    if ($mode === 'apply') {
        catalogAssert(getenv('MILI_CATALOG_APPROVAL') === 'module5-categories-and-shared-tech-attributes', 'Approval guard missing.');
        $backup = getenv('MILI_CATALOG_BACKUP') ?: '';
        $backupHash = getenv('MILI_CATALOG_BACKUP_SHA256') ?: '';
        catalogAssert((bool) preg_match('#^/var/backups/mili-db-prechange-20261203-electronics-catalog-[0-9]{6}\.sql\.gz$#D', $backup), 'Unexpected backup target.');
        catalogAssert(is_file($backup) && !is_link($backup) && filesize($backup) > 0, 'Backup missing.');
        catalogAssert((fileperms($backup) & 0777) === 0600, 'Backup permissions are not private.');
        catalogAssert(time() - filemtime($backup) < 1800, 'Backup is not fresh.');
        catalogAssert((bool) preg_match('/^[a-f0-9]{64}$/D', $backupHash) && hash_equals($backupHash, hash_file('sha256', $backup)), 'Backup hash mismatch.');
        $lock = DB::selectOne("SELECT GET_LOCK('mili.catalog.electronics.20261203', 0) AS acquired");
        catalogAssert((int) $lock->acquired === 1, 'Catalog operation is already running.');
        $lockHeld = true;
    } else {
        DB::statement('SET TRANSACTION READ ONLY');
    }
    DB::beginTransaction();

    $module = DB::table('modules')->where('id', 5)->first(['id', 'module_name', 'module_type', 'status']);
    catalogAssert($module && $module->module_name === 'ტექნიკა' && $module->module_type === 'ecommerce' && (int) $module->status === 1, 'Electronics module identity mismatch.');
    $parents = ['computers' => 922, 'appliances' => 982];
    foreach ([922 => 'ლეპტოპები და კომპიუტერები', 982 => 'საყოფაცხოვრებო ტექნიკა'] as $id => $name) {
        $parent = DB::table('categories')->where('id', $id)->first();
        catalogAssert($parent && $parent->name === $name && (int) $parent->module_id === 5 && (int) $parent->parent_id === 0 && (int) $parent->position === 0 && (int) $parent->status === 1, 'Existing parent mismatch.');
    }
    catalogAssert(!DB::table('system_tax_setups')->where('tax_payer', 'vendor')->where('is_active', 1)->where('is_default', 1)->where('tax_type', 'category_wise')->exists(), 'Category-wise tax requires a separate approved mapping.');
    catalogAssert(FileStorage::getDisk() === 'public', 'Unexpected upload disk.');
    $source = DB::table('categories')->where('id', 922)->first();
    $sourceStorage = DB::table('storages')->where('data_type', 'App\\Models\\Category')->where('data_id', 922)->where('key', 'image')->value('value') ?? 'public';
    catalogAssert($sourceStorage === 'public' && basename($source->image) === $source->image, 'Unexpected source image.');
    $sourcePath = Storage::disk('public')->path('category/'.$source->image);
    catalogAssert(is_file($sourcePath) && getimagesize($sourcePath) !== false, 'Source category image is invalid.');
    $sourceImageHash = hash_file('sha256', $sourcePath);

    $protectedTables = ['categories', 'attributes', 'units', 'items', 'brands', 'store_categories', 'translations', 'storages', 'taxables', 'system_tax_setups'];
    $before = [];
    foreach ($protectedTables as $table) {
        $rows = catalogRows($table);
        $before[$table] = ['ids' => array_column($rows, 'id'), 'sha256' => catalogDigest($rows), 'count' => count($rows)];
    }
    $categoryRepo = $app->make(CategoryRepository::class);
    $categoryService = $app->make(CategoryService::class);
    $translationRepo = $app->make(TranslationRepository::class);
    $createdCategoryIds = [];
    $createdAttributeIds = [];
    $categoryResults = [];
    $attributeResults = [];
    $expectedCategoryLabels = [];
    $expectedAttributeLabels = [];
    $mainImageUrls = [];
    $fakeParentId = -1;

    foreach ($plans as [$key, $parentKey, $labels]) {
        $parentId = $parentKey === null ? 0 : $parents[$parentKey];
        $matches = DB::table('categories')->where('module_id', 5)->where('parent_id', $parentId)->where('name', $labels['default'])->get();
        catalogAssert($matches->count() <= 1, 'Ambiguous existing category.');
        $row = $matches->first();
        $created = false;
        if ($row) {
            catalogAssert((int) $row->position === ($parentKey === null ? 0 : 1) && (int) $row->status === 1, 'Existing planned category is inactive or misplaced.');
        } elseif ($mode === 'apply') {
            $input = ['name' => array_values($labels), 'lang' => array_keys($labels), 'position' => $parentKey === null ? 0 : 1, 'priority' => 0];
            $parentModel = null;
            if ($parentId !== 0) {
                $input['parent_id'] = $parentId;
                $parentModel = App\Models\Category::withoutGlobalScopes()->findOrFail($parentId);
                catalogAssert((int) $parentModel->module_id === 5 && (int) $parentModel->position === 0, 'New subcategory parent mismatch.');
            } else {
                $input['image'] = new UploadedFile($sourcePath, basename($sourcePath), 'image/webp', null, true);
            }
            $request = CategoryAddRequest::create('/', 'POST', $input);
            $validator = Validator::make($input, $request->rules(), $request->messages());
            $request->withValidator($validator);
            $validator->validate();
            $data = $categoryService->getAddData($input, $parentModel);
            if ($parentId === 0) {
                catalogAssert($data['image'] !== $source->image && $data['image'] !== 'def.png', 'New main category must own its image.');
                $uploadedFiles[] = 'category/'.$data['image'];
                catalogAssert(Storage::disk('public')->exists(end($uploadedFiles)), 'New image upload missing.');
                catalogAssert(hash_equals($sourceImageHash, hash_file('sha256', Storage::disk('public')->path(end($uploadedFiles)))), 'Image copy differs from source.');
            }
            $model = $categoryRepo->add($data + ['status' => 1, 'featured' => 0]);
            $translationRepo->addByModel($request, $model, 'App\\Models\\Category', 'name');
            $createdCategoryIds[] = (int) $model->id;
            $row = DB::table('categories')->where('id', $model->id)->first();
            $created = true;
        }
        $parents[$key] = $row ? (int) $row->id : $fakeParentId--;
        if ($row) {
            $expectedCategoryLabels[(int) $row->id] = array_diff_key($labels, ['default' => true]);
        }
        $categoryResults[] = ['name' => $labels['default'], 'parentName' => $parentKey === null ? null : $parentKey, 'parentId' => $parentId > 0 ? $parentId : ($parentKey === null ? 0 : null), 'id' => $row ? (int) $row->id : null, 'position' => $parentKey === null ? 0 : 1, 'moduleId' => 5, 'created' => $created, 'exists' => $row !== null];
    }
    foreach ($attributePlans as $labels) {
        $matches = DB::table('attributes')->where('name', $labels['default'])->get();
        catalogAssert($matches->count() <= 1, 'Ambiguous existing attribute.');
        $row = $matches->first();
        $created = false;
        if (!$row && $mode === 'apply') {
            $model = new Attribute();
            $model->name = $labels['default'];
            $model->save();
            $request = new Request(['lang' => array_keys($labels), 'name' => array_values($labels)]);
            $translationRepo->addByModel($request, $model, 'App\\Models\\Attribute', 'name');
            $createdAttributeIds[] = (int) $model->id;
            $row = DB::table('attributes')->where('id', $model->id)->first();
            $created = true;
        }
        $attributeResults[] = ['name' => $labels['default'], 'id' => $row ? (int) $row->id : null, 'created' => $created, 'exists' => $row !== null, 'scope' => 'shared-dictionary-owner-approved'];
        if ($row) {
            $expectedAttributeLabels[(int) $row->id] = array_diff_key($labels, ['default' => true]);
        }
    }
    $units = DB::table('units')->whereIn('unit', ['ცალი', 'კომპლექტი', 'მეტრი'])->get(['id', 'unit']);
    catalogAssert($units->count() === 3, 'Expected reusable units are missing or duplicated.');
    $existingUnchanged = [];
    foreach ($before as $table => $snapshot) {
        $existingUnchanged[$table] = hash_equals($snapshot['sha256'], catalogDigest(catalogRows($table, $snapshot['ids'])));
        catalogAssert($existingUnchanged[$table], 'Existing records changed: '.$table);
        $growth = DB::table($table)->count() - $snapshot['count'];
        $expected = match ($table) {
            'categories' => count($createdCategoryIds),
            'attributes' => count($createdAttributeIds),
            'translations' => (count($createdCategoryIds) + count($createdAttributeIds)) * 3,
            'storages' => count($createdCategoryIds),
            default => 0,
        };
        catalogAssert($growth === $expected, 'Unexpected row growth: '.$table);
    }
    if ($mode !== 'plan') {
        foreach ($categoryResults as $result) {
            catalogAssert($result['exists'], 'A requested category is absent.');
            $row = DB::table('categories')->where('id', $result['id'])->first();
            catalogAssert(!empty($row->slug), 'Category slug missing.');
            catalogAssert(DB::table('categories')->where('slug', $row->slug)->count() === 1, 'Category slug is not unique.');
            catalogAssert(DB::table('translations')->where('translationable_type', 'App\\Models\\Category')->where('translationable_id', $result['id'])->where('key', 'name')->whereIn('locale', ['ka', 'en', 'ru'])->count() === 3, 'Category translations missing.');
            $translated = DB::table('translations')->where('translationable_type', 'App\\Models\\Category')->where('translationable_id', $result['id'])->where('key', 'name')->pluck('value', 'locale')->all();
            foreach ($expectedCategoryLabels[$result['id']] as $locale => $value) {
                catalogAssert(($translated[$locale] ?? null) === $value, 'Category translation value mismatch.');
            }
            $storage = DB::table('storages')->where('data_type', 'App\\Models\\Category')->where('data_id', $result['id'])->where('key', 'image')->get();
            catalogAssert($storage->count() === 1 && $storage[0]->value === 'public', 'Category image storage mismatch.');
            if ((int) $row->position === 0) {
                catalogAssert($row->image !== $source->image && basename($row->image) === $row->image, 'Main category does not own its image.');
                $imagePath = Storage::disk('public')->path('category/'.$row->image);
                catalogAssert(is_file($imagePath) && getimagesize($imagePath) !== false && hash_equals($sourceImageHash, hash_file('sha256', $imagePath)), 'Main category image verification failed.');
                $mainImageUrls[(int) $row->id] = App\Models\Category::withoutGlobalScopes()->findOrFail($row->id)->image_full_url;
            } else {
                catalogAssert($row->image === 'def.png', 'Unexpected subcategory image.');
            }
        }
        foreach ($attributeResults as $result) {
            catalogAssert($result['exists'], 'A requested attribute is absent.');
            catalogAssert(DB::table('translations')->where('translationable_type', 'App\\Models\\Attribute')->where('translationable_id', $result['id'])->where('key', 'name')->whereIn('locale', ['ka', 'en', 'ru'])->count() === 3, 'Attribute translations missing.');
            $translated = DB::table('translations')->where('translationable_type', 'App\\Models\\Attribute')->where('translationable_id', $result['id'])->where('key', 'name')->pluck('value', 'locale')->all();
            foreach ($expectedAttributeLabels[$result['id']] as $locale => $value) {
                catalogAssert(($translated[$locale] ?? null) === $value, 'Attribute translation value mismatch.');
            }
        }
    }
    $counts = DB::table('categories')->where('module_id', 5)->select('position', DB::raw('COUNT(*) AS total'))->groupBy('position')->get();
    if ($mode === 'apply') {
        DB::commit();
        $committed = true;
        ApiCache::bust('category', 'reference', 'translation');
    } else {
        DB::rollBack();
    }
    if ($lockHeld) {
        DB::selectOne("SELECT RELEASE_LOCK('mili.catalog.electronics.20261203')");
        $lockHeld = false;
    }
    echo json_encode([
        'operation' => 'catalog-electronics-20261203', 'mode' => $mode, 'verifiedAtUtc' => gmdate('c'),
        'committed' => $committed, 'moduleId' => 5, 'categories' => $categoryResults,
        'attributes' => $attributeResults, 'reusedUnits' => $units,
        'createdCategoryIds' => $createdCategoryIds, 'createdAttributeIds' => $createdAttributeIds,
        'categoryCounts' => $counts, 'existingRowsUnchanged' => $existingUnchanged,
        'createdImages' => $uploadedFiles, 'imageSourceCategoryId' => 922, 'sourceImageUnchanged' => hash_equals($sourceImageHash, hash_file('sha256', $sourcePath)),
        'translationValuesVerified' => $mode !== 'plan', 'imageStorageVerified' => $mode !== 'plan', 'mainImageUrls' => $mainImageUrls,
        'existingProductsAssignedAttributes' => false, 'storeCategoriesCreated' => false,
        'otherModuleCategoriesChanged' => false, 'financialSettingsChanged' => false,
        'applicationCodeChanged' => false, 'rebuildRequired' => false,
    ], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT), "\n";
} catch (Throwable $error) {
    if (class_exists(DB::class) && isset($app) && DB::transactionLevel() > 0) {
        DB::rollBack();
    }
    // Only remove fresh, operation-owned uploads after rollback; never shared source art.
    if (!$committed && isset($app)) {
        foreach ($uploadedFiles as $path) {
            if (preg_match('#^category/[0-9]{4}-[0-9]{2}-[0-9]{2}-[a-f0-9]+\.webp$#D', $path)) {
                Storage::disk('public')->delete($path);
            }
        }
    }
    if ($lockHeld) {
        DB::selectOne("SELECT RELEASE_LOCK('mili.catalog.electronics.20261203')");
    }
    // No raw exception, database credentials, or provider content in console output.
    fwrite(STDERR, json_encode(['operation' => 'catalog-electronics-20261203', 'status' => $committed ? 'committed-followup-required' : 'not-committed', 'errorType' => get_class($error), 'safeReason' => $error instanceof RuntimeException && get_class($error) === RuntimeException::class ? $error->getMessage() : 'Validation or framework operation failed; inspect securely.'], JSON_UNESCAPED_UNICODE)."\n");
    exit(1);
}
